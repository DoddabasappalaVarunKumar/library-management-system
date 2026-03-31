const sql = require("mssql");

const config = {
    server: "127.0.0.1",
    port: 1433,
    database: "varun_db",
    user: "sa",
    password: "1234", // your password
    options: {
        trustServerCertificate: true
    }
};

const poolPromise = new sql.ConnectionPool(config)
    .connect()
    .then(pool => {
        console.log("Connected to SQL Server ✅");
        return pool;
    })
    .catch(err => {
        console.error("DB Error ❌", err);
        throw err;
    });

module.exports = poolPromise;