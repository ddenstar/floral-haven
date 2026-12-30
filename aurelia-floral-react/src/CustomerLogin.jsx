import React, { useState } from "react";
import { apiUrl } from "./api";

function CustomerLogin({ onLogin, notice = "" }) {
  const [mode, setMode] = useState("login");

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    phone: ""
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const updateField = (event) => {
    setForm({
      ...form,
      [event.target.name]: event.target.value
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;

    setError("");
    setLoading(true);

    const endpoint =
      mode === "login"
        ? apiUrl("/api/customers/login")
        : apiUrl("/api/customers/register");

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(form)
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || "Something went wrong.");
        return;
      }

      localStorage.setItem(
        "floralCustomerToken",
        data.token
      );

      onLogin(data.token);
    } catch (error) {
      setError("Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="customer-login-page">
      <div className="customer-login-card">
        <p className="customer-login-brand">
          FLORAL HAVEN
        </p>

        <h1>
          {mode === "login"
            ? "Welcome Back"
            : "Create Account"}
        </h1>

        <p className="customer-login-subtitle">
          {mode === "login"
            ? "Sign in to see your orders and rewards."
            : "Create an account to earn rewards and track your orders."}
        </p>

        {(error || notice) && (
          <div className="customer-login-error" role="alert">
            {error || notice}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === "register" && (
            <>
              <label htmlFor="customer-name">Full Name</label>
              <input
                id="customer-name"
                name="name"
                value={form.name}
                onChange={updateField}
                required
              />

              <label htmlFor="customer-phone">Phone</label>
              <input
                id="customer-phone"
                name="phone"
                value={form.phone}
                onChange={updateField}
              />
            </>
          )}

          <label htmlFor="customer-email">Email</label>
          <input
            id="customer-email"
            type="email"
            name="email"
            autoComplete="email"
            autoCapitalize="none"
            value={form.email}
            onChange={updateField}
            required
          />

          <label htmlFor="customer-password">Password</label>
          <input
            id="customer-password"
            type="password"
            name="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={form.password}
            onChange={updateField}
            required
          />

          <button type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "login"
              ? "Sign In"
              : "Create Account"}
          </button>
        </form>

        <button
          className="customer-login-switch"
          onClick={() =>
            setMode(
              mode === "login"
                ? "register"
                : "login"
            )
          }
        >
          {mode === "login"
            ? "Don't have an account? Create one"
            : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}

export default CustomerLogin;