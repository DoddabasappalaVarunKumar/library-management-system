const express = require("express");
const cors = require("cors");
const path = require("path");
const sql = require("mssql");
const bcrypt = require("bcryptjs");
const poolPromise = require("./db");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

async function ensureIssuedBookColumns(pool) {
    await pool.request().query(`
        IF NOT EXISTS (
            SELECT 1 FROM sys.columns
            WHERE object_id = OBJECT_ID('issued_books')
            AND name = 'issued_at'
        )
        ALTER TABLE issued_books ADD issued_at datetime2 NULL;
    `);

    await pool.request().query(`
        IF NOT EXISTS (
            SELECT 1 FROM sys.columns
            WHERE object_id = OBJECT_ID('issued_books')
            AND name = 'returned_at'
        )
        ALTER TABLE issued_books ADD returned_at datetime2 NULL;
    `);

    await pool.request().query(`
        IF NOT EXISTS (
            SELECT 1 FROM sys.columns
            WHERE object_id = OBJECT_ID('issued_books')
            AND name = 'phone_number'
        )
        ALTER TABLE issued_books ADD phone_number nvarchar(50) NULL;
    `);
}

async function ensureBookQuantityColumns(pool) {
    const totalQuantityExists = await pool.request().query(`
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('books')
          AND name = 'total_quantity'
    `);

    const availableCountExists = await pool.request().query(`
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('books')
          AND name = 'available_count'
    `);

    const addedTotalQuantity = totalQuantityExists.recordset.length === 0;
    const addedAvailableCount = availableCountExists.recordset.length === 0;

    if (addedTotalQuantity) {
        await pool.request().query(`
            ALTER TABLE books ADD total_quantity INT NOT NULL DEFAULT 1;
        `);
    }

    if (addedAvailableCount) {
        await pool.request().query(`
            ALTER TABLE books ADD available_count INT NOT NULL DEFAULT 1;
        `);
    }

    if (addedTotalQuantity || addedAvailableCount) {
        await pool.request().query(`
            UPDATE books
            SET
                total_quantity = 1,
                available_count = CASE WHEN available = 1 THEN 1 ELSE 0 END
            WHERE total_quantity = 1 AND available_count = 1;
        `);
    }
}

async function ensureUsersTable(pool) {
    await pool.request().query(`
        IF NOT EXISTS (
            SELECT 1 FROM sys.objects
            WHERE object_id = OBJECT_ID(N'users')
            AND type = N'U'
        )
        CREATE TABLE users (
            id INT IDENTITY(1,1) PRIMARY KEY,
            username NVARCHAR(255) NOT NULL UNIQUE,
            password NVARCHAR(255) NOT NULL,
            role NVARCHAR(50) NULL
        );
    `);

    const defaultPasswordHash = await bcrypt.hash("13052006", 10);

    await pool.request()
        .input("username", sql.NVarChar(255), "varun")
        .input("password", sql.NVarChar(255), defaultPasswordHash)
        .query(`
            IF NOT EXISTS (
                SELECT 1 FROM users WHERE username = @username
            )
            INSERT INTO users (username, password, role)
            VALUES (@username, @password, 'admin');
        `);
}

poolPromise
    .then(async pool => {
        await ensureIssuedBookColumns(pool);
        await ensureBookQuantityColumns(pool);
        await ensureUsersTable(pool);
    })
    .catch(err => {
        console.error("Initialization error", err);
    });

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get(["/login", "/login.html"], (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get(["/register", "/register.html"], (req, res) => {
    res.sendFile(path.join(__dirname, "public", "register.html"));
});

app.post("/login", async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).send("Username and password are required.");
    }

    try {
        const pool = await poolPromise;
        const result = await pool.request()
            .input("username", sql.NVarChar(255), username)
            .query("SELECT password FROM users WHERE username = @username");

        if (result.recordset.length === 0) {
            return res.status(401).send("Invalid username or password.");
        }

        const user = result.recordset[0];
        const validPassword = await bcrypt.compare(password, user.password);

        if (!validPassword) {
            return res.status(401).send("Invalid username or password.");
        }

        res.send("Login successful.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error processing login.");
    }
});

function isStrongPassword(password) {
    return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(password);
}

app.post("/register", async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).send("Username and password are required.");
    }

    if (!isStrongPassword(password)) {
        return res.status(400).send("Password must be at least 8 characters and include uppercase, lowercase, number, and special character.");
    }

    try {
        const pool = await poolPromise;
        const existing = await pool.request()
            .input("username", sql.NVarChar(255), username)
            .query("SELECT id FROM users WHERE username = @username");

        if (existing.recordset.length > 0) {
            return res.status(409).send("Username already exists.");
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        await pool.request()
            .input("username", sql.NVarChar(255), username)
            .input("password", sql.NVarChar(255), hashedPassword)
            .query("INSERT INTO users (username, password, role) VALUES (@username, @password, 'user')");

        res.send("User registered successfully. You can now log in.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error registering user.");
    }
});

app.get("/books", async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT ROW_NUMBER() OVER (ORDER BY b.id ASC) AS sequence,
                   b.id,
                   b.title,
                   b.author,
                   b.available,
                   b.total_quantity,
                   b.available_count,
                   hist.last_issued_at,
                   hist.last_returned_at
            FROM books b
            OUTER APPLY (
                SELECT
                    MAX(issued_at) AS last_issued_at,
                    MAX(returned_at) AS last_returned_at
                FROM issued_books ib
                WHERE ib.book_id = b.id
            ) hist
            ORDER BY b.id ASC
        `);
        res.json(result.recordset);
    } catch (err) {
        console.error(err);
        res.status(500).send("Error fetching books");
    }
});

app.get("/history", async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT 
                ROW_NUMBER() OVER (ORDER BY ib.issued_at DESC, ib.id DESC) AS record_no,
                ib.id,
                ib.book_id,
                b.title,
                b.author,
                ib.student_name,
                ib.phone_number,
                ib.issued_at,
                ib.returned_at,
                CASE 
                    WHEN ib.returned_at IS NULL THEN 'Issued' 
                    ELSE 'Returned' 
                END AS status
            FROM issued_books ib
            LEFT JOIN books b ON b.id = ib.book_id
            ORDER BY ib.issued_at DESC, ib.id DESC
        `);
        res.json(result.recordset);
    } catch (err) {
        console.error(err);
        res.status(500).send("Error fetching history");
    }
});

app.get("/stats", async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                COUNT(*) AS totalBooks,
                SUM(CASE WHEN available_count > 0 THEN 1 ELSE 0 END) AS availableBooks,
                SUM(CASE WHEN available_count = 0 THEN 1 ELSE 0 END) AS issuedBooks
            FROM books
        `);
        res.json(result.recordset[0]);
    } catch (err) {
        console.error(err);
        res.status(500).send("Error fetching stats");
    }
});

app.post("/add-book", async (req, res) => {
    const { title, author, quantity } = req.body;
    const bookQuantity = Number(quantity) || 1;

    if (!title || !author) {
        return res.status(400).send("Title and author are required.");
    }

    if (!Number.isInteger(bookQuantity) || bookQuantity < 1) {
        return res.status(400).send("Quantity must be a whole number of at least 1.");
    }

    try {
        const pool = await poolPromise;
        await pool.request()
            .input("title", sql.NVarChar(255), title)
            .input("author", sql.NVarChar(255), author)
            .input("quantity", sql.Int, bookQuantity)
            .input("available", sql.Int, bookQuantity > 0 ? 1 : 0)
            .query("INSERT INTO books (title, author, available, total_quantity, available_count) VALUES (@title, @author, @available, @quantity, @quantity)");
        res.send("Book added successfully.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error adding book.");
    }
});

app.post("/delete-history", async (req, res) => {
    const { history_id } = req.body;
    const historyId = Number(history_id);

    if (!historyId) {
        return res.status(400).send("History record ID is required.");
    }

    try {
        const pool = await poolPromise;
        const result = await pool.request()
            .input("history_id", sql.Int, historyId)
            .query("DELETE FROM issued_books WHERE id = @history_id");

        if (result.rowsAffected[0] === 0) {
            return res.status(404).send("History record not found.");
        }

        res.send("History record deleted successfully.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error deleting history record.");
    }
});

app.post("/delete-book", async (req, res) => {
    const { book_id } = req.body;
    const bookId = Number(book_id);

    if (!bookId) {
        return res.status(400).send("Book ID is required.");
    }

    try {
        const pool = await poolPromise;
        const existing = await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("SELECT available_count, total_quantity FROM books WHERE id = @book_id");

        if (existing.recordset.length === 0) {
            return res.status(404).send("Book not found.");
        }

        if (existing.recordset[0].available_count < existing.recordset[0].total_quantity) {
            return res.status(400).send("Cannot delete a book while copies are issued.");
        }

        await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("DELETE FROM books WHERE id = @book_id");

        res.send("Book deleted successfully.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error deleting book.");
    }
});

app.delete("/delete-book/:book_id", async (req, res) => {
    const bookId = Number(req.params.book_id);

    if (!bookId) {
        return res.status(400).send("Book ID is required.");
    }

    try {
        const pool = await poolPromise;
        const existing = await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("SELECT available_count, total_quantity FROM books WHERE id = @book_id");

        if (existing.recordset.length === 0) {
            return res.status(404).send("Book not found.");
        }

        if (existing.recordset[0].available_count < existing.recordset[0].total_quantity) {
            return res.status(400).send("Cannot delete a book while copies are issued.");
        }

        await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("DELETE FROM books WHERE id = @book_id");

        res.send("Book deleted successfully.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error deleting book.");
    }
});

app.post("/issue-book", async (req, res) => {
    const { book_id, student_name } = req.body;
    const bookId = Number(book_id);

    if (!bookId || !student_name) {
        return res.status(400).send("Book ID and student name are required.");
    }

    try {
        const pool = await poolPromise;
        const existing = await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("SELECT available_count FROM books WHERE id = @book_id");

        if (existing.recordset.length === 0) {
            return res.status(404).send("Book not found.");
        }

        if (existing.recordset[0].available_count <= 0) {
            return res.status(400).send("Book is already issued.");
        }

        const { phone_number } = req.body;

        if (!phone_number) {
            return res.status(400).send("Phone number is required when issuing a book.");
        }

        await pool.request()
            .input("book_id", sql.Int, bookId)
            .input("student_name", sql.NVarChar(255), student_name)
            .input("phone_number", sql.NVarChar(50), phone_number)
            .query("INSERT INTO issued_books (book_id, student_name, phone_number, issued_at) VALUES (@book_id, @student_name, @phone_number, GETDATE())");

        await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("UPDATE books SET available_count = available_count - 1, available = CASE WHEN available_count > 1 THEN 1 ELSE 0 END WHERE id = @book_id");

        res.send("Book issued successfully.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error issuing book.");
    }
});

app.post("/return-book", async (req, res) => {
    const { book_id } = req.body;
    const bookId = Number(book_id);

    if (!bookId) {
        return res.status(400).send("Book ID is required.");
    }

    try {
        const pool = await poolPromise;
        const existing = await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("SELECT available_count FROM books WHERE id = @book_id");

        if (existing.recordset.length === 0) {
            return res.status(404).send("Book not found.");
        }

        if (existing.recordset[0].available_count > 0) {
            return res.status(400).send("Book is already available.");
        }

        const returnResult = await pool.request()
            .input("book_id", sql.Int, bookId)
            .query(`
                WITH latest_issue AS (
                    SELECT TOP (1) id
                    FROM issued_books
                    WHERE book_id = @book_id AND returned_at IS NULL
                    ORDER BY issued_at DESC, id DESC
                )
                UPDATE ib
                SET returned_at = GETDATE()
                FROM issued_books ib
                INNER JOIN latest_issue li ON ib.id = li.id;
            `);

        if (returnResult.rowsAffected[0] === 0) {
            return res.status(500).send("No open issue record found for this book.");
        }

        await pool.request()
            .input("book_id", sql.Int, bookId)
            .query("UPDATE books SET available_count = available_count + 1, available = 1 WHERE id = @book_id");

        res.send("Book returned successfully.");
    } catch (err) {
        console.error(err);
        res.status(500).send("Error returning book.");
    }
});

(async () => {
    try {
        const pool = await poolPromise;
        await ensureIssuedBookColumns(pool);
        await ensureBookQuantityColumns(pool);
        app.listen(3000, () => {
            console.log("Server running on http://localhost:3000");
        });
    } catch (err) {
        console.error("Server failed to start due to DB connection error", err);
    }
})();