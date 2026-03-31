const registerForm = document.getElementById("registerForm");
const registerUser = document.getElementById("registerUser");
const registerPass = document.getElementById("registerPass");
const registerPassConfirm = document.getElementById("registerPassConfirm");
const registerMessage = document.getElementById("registerMessage");

function showRegisterMessage(message, type = "info") {
    if (!registerMessage) return;
    registerMessage.textContent = message;
    registerMessage.style.color = type === "error" ? "#902b2b" : "#0f5132";
}

function isStrongPassword(password) {
    return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(password);
}

registerForm.addEventListener("submit", async event => {
    event.preventDefault();

    const username = registerUser.value.trim();
    const password = registerPass.value.trim();
    const confirmPassword = registerPassConfirm.value.trim();

    if (!username || !password || !confirmPassword) {
        showRegisterMessage("Please fill out all fields.", "error");
        return;
    }

    if (password !== confirmPassword) {
        showRegisterMessage("Passwords do not match.", "error");
        return;
    }

    if (!isStrongPassword(password)) {
        showRegisterMessage("Password must be 8+ chars and include uppercase, lowercase, number, and special character.", "error");
        return;
    }

    try {
        const response = await fetch("/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ username, password })
        });

        const text = await response.text();

        if (!response.ok) {
            showRegisterMessage(text || "Unable to register user.", "error");
            return;
        }

        showRegisterMessage(text, "info");
        setTimeout(() => {
            window.location.href = "/index.html";
        }, 1200);
    } catch (error) {
        console.error(error);
        showRegisterMessage("Unable to reach server. Try again later.", "error");
    }
});
