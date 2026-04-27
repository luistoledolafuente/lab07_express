const API_URL = "http://localhost:3000/api";
const ACCESS_TOKEN_DURATION = 40;

let accessToken = localStorage.getItem("accessToken");
let refreshToken = localStorage.getItem("refreshToken");
let accessExpiresAt = localStorage.getItem("accessExpiresAt");
let countdownInterval = null;

const $ = (id) => document.getElementById(id);

const alertEl = $("alert");
const loginForm = $("login-form");
const registerForm = $("register-form");
const dashboard = $("dashboard");

function showAlert(message, type = "error") {
  alertEl.className = `alert ${type}`;
  alertEl.textContent = message;
  alertEl.classList.remove("hidden");
  setTimeout(() => alertEl.classList.add("hidden"), 5000);
}

function hideAlert() {
  alertEl.classList.add("hidden");
}

function showForm(formId) {
  loginForm.classList.remove("active");
  registerForm.classList.remove("active");
  $(formId).classList.add("active");
  hideAlert();
}

function showDashboard(user) {
  loginForm.classList.remove("active");
  registerForm.classList.remove("active");
  dashboard.classList.remove("hidden");
  $("user-name").textContent = user.username || "N/A";
  $("user-email").textContent = user.email || "N/A";
  $("user-roles").textContent = (user.roles || []).join(", ") || "N/A";
  updateTokenDisplay();
  startCountdown();
  showAlert(`Bienvenido ${user.username}`, "success");
}

function updateTokenDisplay() {
  $("access-token-display").textContent = accessToken
    ? accessToken.substring(0, 40) + "..."
    : "No disponible";
  $("refresh-token-display").textContent = refreshToken
    ? refreshToken.substring(0, 30) + "..."
    : "No disponible";
  if (accessExpiresAt) {
    const expDate = new Date(parseInt(accessExpiresAt));
    $("access-expires").textContent = `Expira: ${expDate.toLocaleTimeString()}`;
  }
}

function startCountdown() {
  if (countdownInterval) clearInterval(countdownInterval);
  const updateCountdown = () => {
    const remaining = parseInt(accessExpiresAt) - Date.now();
    if (remaining <= 0) {
      $("countdown").textContent = "EXPIRADO";
      $("countdown").style.color = "#dc3545";
      clearInterval(countdownInterval);
    } else {
      const secs = Math.floor(remaining / 1000);
      $("countdown").textContent = `${secs}s`;
      $("countdown").style.color = secs < 15 ? "#dc3545" : "#856404";
    }
  };
  updateCountdown();
  countdownInterval = setInterval(updateCountdown, 1000);
}

function setTokens(data) {
  accessToken = data.accessToken;
  refreshToken = data.refreshToken;
  localStorage.setItem("accessToken", accessToken);
  localStorage.setItem("refreshToken", refreshToken);
  localStorage.setItem("username", data.username || "");
  localStorage.setItem("email", data.email || "");
  localStorage.setItem("roles", JSON.stringify(data.roles || []));
  accessExpiresAt = Date.now() + ACCESS_TOKEN_DURATION * 1000;
  localStorage.setItem("accessExpiresAt", accessExpiresAt);
}

function clearTokens() {
  accessToken = null;
  refreshToken = null;
  accessExpiresAt = null;
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
  localStorage.removeItem("accessExpiresAt");
  localStorage.removeItem("username");
  localStorage.removeItem("email");
  localStorage.removeItem("roles");
  if (countdownInterval) clearInterval(countdownInterval);
}

async function apiRequest(endpoint, method = "GET", body = null, useRefresh = false) {
  const token = useRefresh ? refreshToken : accessToken;
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);
  const res = await fetch(`${API_URL}${endpoint}`, options);
  const data = await res.json();
  if (!res.ok) throw { status: res.status, data };
  return data;
}

async function handleRefresh() {
  try {
    const data = await apiRequest("/auth/refresh", "POST", { refreshToken });
    setTokens(data.data);
    updateTokenDisplay();
    startCountdown();
    showAlert("Token renovado", "success");
    return data;
  } catch (error) {
    clearTokens();
    showAlert(error.data?.message || "Sesión expirada", "error");
    logoutFlow();
    return null;
  }
}

async function handleProtectedRequest(endpoint, method = "GET", body = null) {
  try {
    return await apiRequest(endpoint, method, body);
  } catch (error) {
    if (error.status === 401) {
      const refreshed = await handleRefresh();
      if (refreshed) {
        return await apiRequest(endpoint, method, body);
      }
    }
    throw error;
  }
}

$("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("login-email").value;
  const password = $("login-password").value;
  try {
    const data = await apiRequest("/auth/signin", "POST", { email, password });
    setTokens(data.data);
    showDashboard(data.data);
  } catch (error) {
    showAlert(error.data?.message || "Error en login");
  }
});

$("form-register").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = $("register-username").value;
  const email = $("register-email").value;
  const password = $("register-password").value;
  try {
    await apiRequest("/auth/signup", "POST", { username, email, password });
    showAlert("Registro exitoso. Inicia sesión.", "success");
    showForm("login-form");
    $("login-email").value = email;
  } catch (error) {
    showAlert(error.data?.message || "Error en registro");
  }
});

$("show-register").addEventListener("click", (e) => {
  e.preventDefault();
  showForm("register-form");
});

$("show-login").addEventListener("click", (e) => {
  e.preventDefault();
  showForm("login-form");
});

$("btn-refresh").addEventListener("click", async () => {
  await handleRefresh();
});

$("btn-logout").addEventListener("click", logoutFlow);

async function logoutFlow() {
  try {
    await apiRequest("/auth/logout", "POST", { refreshToken }, true);
  } catch (e) {}
  clearTokens();
  dashboard.classList.add("hidden");
  showForm("login-form");
  showAlert("Sesión cerrada", "success");
}

if (accessToken && refreshToken && accessExpiresAt) {
  if (parseInt(accessExpiresAt) > Date.now()) {
    showDashboard({
      username: localStorage.getItem("username") || "Restored",
      email: localStorage.getItem("email") || "",
      roles: JSON.parse(localStorage.getItem("roles") || "[]")
    });
    updateTokenDisplay();
    startCountdown();
  } else {
    handleRefresh();
  }
}