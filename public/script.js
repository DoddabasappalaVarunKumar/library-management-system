const API = window.location.origin;
const bookTable = document.getElementById("bookTable");
const statusMessage = document.getElementById("statusMessage");
const addBookForm = document.getElementById("addBookForm");
const issueForm = document.getElementById("issueForm");
const issueButton = document.getElementById("issueButton");
const returnButton = document.getElementById("returnButton");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");
const accountName = document.getElementById("accountName");
const phoneInput = document.getElementById("phone_number");
const totalBooksCount = document.getElementById("totalBooks");
const availableCount = document.getElementById("availableCount");
const issuedCount = document.getElementById("issuedCount");
const historyTable = document.getElementById("historyTable");
const sequenceToIdMap = {};

if (!localStorage.getItem("libraryLoggedIn")) {
    window.location.href = "/";
}

if (accountName) {
    accountName.textContent = localStorage.getItem("libraryUser") || "Library Manager";
}

function updateStatus(message, type = "info") {
    statusMessage.textContent = message;
    statusMessage.style.color = type === "error" ? "#902b2b" : "#102a43";
}

function formatDateTime(value) {
    if (!value) return "-";
    const date = new Date(value);
    return date.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
}

async function loadBooks() {
    try {
        const response = await fetch(`${API}/books`);
        const books = await response.json();

        if (!Array.isArray(books)) {
            throw new Error("Unexpected response from server.");
        }

        Object.keys(sequenceToIdMap).forEach(key => delete sequenceToIdMap[key]);

        bookTable.innerHTML = books.map((book, index) => {
            const sequence = book.sequence ?? index + 1;
            sequenceToIdMap[sequence] = book.id;
            const availableCountValue = Number(book.available_count ?? (book.available ? 1 : 0));
            const status = availableCountValue > 0 ? "Available" : "Issued";
            const pillClass = availableCountValue > 0 ? "available" : "issued";
            const actionButtons = availableCountValue > 0
                ? `<button class="primary" data-id="${book.id}" data-action="issue">Issue</button>`
                : `<button class="secondary" data-id="${book.id}" data-action="return">Return</button>`;

            return `
                <tr>
                    <td>${sequence}</td>
                    <td>${book.title}</td>
                    <td>${book.author}</td>
                    <td>${availableCountValue}</td>
                    <td><span class="status-pill ${pillClass}">${status}</span></td>
                    <td>${actionButtons}</td>
                </tr>`;
        }).join("");

        const total = books.length;
        const available = books.filter(book => Number(book.available_count ?? (book.available ? 1 : 0)) > 0).length;
        const issued = total - available;

        if (totalBooksCount) totalBooksCount.textContent = total;
        if (availableCount) availableCount.textContent = available;
        if (issuedCount) issuedCount.textContent = issued;

        updateStatus(`Loaded ${books.length} books.`);
    } catch (error) {
        console.error(error);
        updateStatus("Could not load books. Check the server and try again.", "error");
    }
}

async function loadHistory() {
    if (!historyTable) return;

    try {
        const response = await fetch(`${API}/history`);
        const history = await response.json();

        if (!Array.isArray(history)) {
            throw new Error("Unexpected response from server.");
        }

        historyTable.innerHTML = history.map(record => {
            const statusClass = record.status === "Issued" ? "issued" : "available";
            return `
                <tr>
                    <td>${record.id}</td>
                    <td>${record.book_id}</td>
                    <td>${record.title || "Unknown"}</td>
                    <td>${record.student_name}</td>
                    <td>${record.phone_number || "-"}</td>
                    <td>${formatDateTime(record.issued_at)}</td>
                    <td>${formatDateTime(record.returned_at)}</td>
                    <td><span class="status-pill ${statusClass}">${record.status}</span></td>
                </tr>`;
        }).join("");
    } catch (error) {
        console.error(error);
        if (historyTable) {
            historyTable.innerHTML = `<tr><td colspan="8">Unable to load history.</td></tr>`;
        }
    }
}

async function postJson(path, body) {
    const response = await fetch(`${API}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    const text = await response.text();

    if (!response.ok) {
        throw new Error(text);
    }

    return text;
}

addBookForm.addEventListener("submit", async event => {
    event.preventDefault();

    const title = document.getElementById("title").value.trim();
    const author = document.getElementById("author").value.trim();
    const quantity = Number(document.getElementById("quantity").value);

    if (!title || !author) {
        updateStatus("Please provide both title and author.", "error");
        return;
    }

    if (!quantity || quantity < 1) {
        updateStatus("Please enter a valid quantity of at least 1.", "error");
        return;
    }

    try {
        const message = await postJson("add-book", { title, author, quantity });
        updateStatus(message);
        addBookForm.reset();
        loadBooks();
    } catch (error) {
        updateStatus(error.message, "error");
    }
});

issueButton.addEventListener("click", async () => {
    const enteredBookId = Number(document.getElementById("book_id").value);
    const bookId = sequenceToIdMap[enteredBookId] ?? enteredBookId;
    const studentName = document.getElementById("student_name").value.trim();
    const phoneNumber = phoneInput ? phoneInput.value.trim() : "";

    if (!enteredBookId || !studentName || !phoneNumber) {
        updateStatus("Enter book ID, student name, and phone number.", "error");
        return;
    }

    try {
        const message = await postJson("issue-book", {
            book_id: bookId,
            student_name: studentName,
            phone_number: phoneNumber
        });
        updateStatus(message);
        issueForm.reset();
        await Promise.all([loadBooks(), loadHistory()]);
    } catch (error) {
        updateStatus(error.message, "error");
    }
});

returnButton.addEventListener("click", async () => {
    const enteredBookId = Number(document.getElementById("book_id").value);
    const bookId = sequenceToIdMap[enteredBookId] ?? enteredBookId;

    if (!enteredBookId) {
        updateStatus("Enter a valid book ID to return.", "error");
        return;
    }

    try {
        const message = await postJson("return-book", { book_id: bookId });
        updateStatus(message);
        issueForm.reset();
        await Promise.all([loadBooks(), loadHistory()]);
    } catch (error) {
        updateStatus(error.message, "error");
    }
});

refreshButton.addEventListener("click", async () => {
    await Promise.all([loadBooks(), loadHistory()]);
});

if (logoutButton) {
    logoutButton.addEventListener("click", () => {
        localStorage.removeItem("libraryLoggedIn");
        localStorage.removeItem("libraryUser");
        window.location.href = "/";
    });
}

bookTable.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button) return;

    const bookId = Number(button.dataset.id);
    const action = button.dataset.action;

    if (action === "issue") {
        const studentName = prompt("Enter student name to issue this book:");
        const phoneNumber = prompt("Enter student phone number:");
        if (!studentName || !phoneNumber) {
            updateStatus("Issuing cancelled.", "error");
            return;
        }

        try {
            const message = await postJson("issue-book", {
                book_id: bookId,
                student_name: studentName.trim(),
                phone_number: phoneNumber.trim()
            });
            updateStatus(message);
            await Promise.all([loadBooks(), loadHistory()]);
        } catch (error) {
            updateStatus(error.message, "error");
        }
    }

    if (action === "return") {
        try {
            const message = await postJson("return-book", { book_id: bookId });
            updateStatus(message);
            await Promise.all([loadBooks(), loadHistory()]);
        } catch (error) {
            updateStatus(error.message, "error");
        }
    }
});

Promise.all([loadBooks(), loadHistory()]);