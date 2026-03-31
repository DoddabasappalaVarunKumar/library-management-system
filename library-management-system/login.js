const loginForm = document.getElementById("loginForm");
const loginUser = document.getElementById("loginUser");
const loginPass = document.getElementById("loginPass");
const loginMessageWrap = document.getElementById("loginMessageWrap");
const loginMessage = document.getElementById("loginMessage");

if (localStorage.getItem("libraryLoggedIn")) {
    window.location.href = "/dashboard.html";
}

function showLoginMessage(message, type = "info") {
    if (!loginMessage || !loginMessageWrap) return;
    loginMessageWrap.classList.remove("hidden");
    loginMessage.textContent = message;

    if (type === "error") {
        loginMessage.className = "text-xs font-medium px-3 py-2 rounded-lg bg-red-50 text-red-700 border border-red-200";
        loginForm.classList.add("shake");
        setTimeout(() => loginForm.classList.remove("shake"), 400);
    } else {
        loginMessage.className = "text-xs font-medium px-3 py-2 rounded-lg bg-green-50 text-green-700 border border-green-200";
    }
}

if (loginForm) {
    loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const username = loginUser.value.trim();
    const password = loginPass.value.trim();

    if (!username || !password) {
        showLoginMessage("Please enter both username and password.", "error");
        return;
    }

    try {
        const response = await fetch("/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ username, password })
        });

        if (!response.ok) {
            const errorText = await response.text();
            showLoginMessage(errorText || "Invalid username or password.", "error");
            return;
        }

        localStorage.setItem("libraryLoggedIn", "true");
        localStorage.setItem("libraryUser", username);
        window.location.href = "/dashboard.html";
    } catch (error) {
        console.error(error);
        showLoginMessage("Unable to reach server. Try again later.", "error");
    }
});
}
