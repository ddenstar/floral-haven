import React, { useState } from "react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export default function SetupRequestForm({ setup, onComplete }) {
  const [form, setForm] = useState({ name: "", contact: "", date: "", location: "", budget: "", notes: "" });
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.name.trim() || !form.contact.trim() || !form.date || !form.location.trim()) {
      setError("Please provide your name, contact information, event date, and location.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/setup-requests`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestType: setup.type, setupId: setup.id, setupTitle: setup.title, setupImage: setup.image, customerName: form.name, contact: form.contact, eventDate: form.date, location: form.location, budget: form.budget, notes: form.notes })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save your request.");
      setSaved(true);
      onComplete?.(data.request);
    } catch (submissionError) { setError(submissionError.message); } finally { setBusy(false); }
  };

  if (saved) return <p className="request-success" role="status">Your request was saved. We will be in touch soon.</p>;
  return <form className="setup-request-form" onSubmit={submit}>
    <h3>Request {setup.title}</h3>
    <div className="request-selected-setup">
      <img src={setup.image} alt={`${setup.title} setup`} />
      <p className="request-selected">{setup.type === "decor" ? "Decor" : "Event"} setup selected: {setup.title}</p>
    </div>
    {error && <p className="request-error" role="alert">{error}</p>}
    <label htmlFor="setup-request-name">Your name</label>
    <input id="setup-request-name" name="name" placeholder="Your name" value={form.name} onChange={update} required />
    <label htmlFor="setup-request-contact">Email or phone</label>
    <input id="setup-request-contact" name="contact" placeholder="Email or phone" value={form.contact} onChange={update} required />
    <label htmlFor="setup-request-date">Event date</label>
    <input id="setup-request-date" name="date" type="date" value={form.date} onChange={update} required />
    <label htmlFor="setup-request-location">Event location</label>
    <input id="setup-request-location" name="location" placeholder="Event location" value={form.location} onChange={update} required />
    <label htmlFor="setup-request-budget">Optional budget</label>
    <input id="setup-request-budget" name="budget" placeholder="Optional budget" value={form.budget} onChange={update} />
    <label htmlFor="setup-request-notes">Optional notes</label>
    <textarea id="setup-request-notes" name="notes" placeholder="Optional notes" value={form.notes} onChange={update} />
    <button className="button button-dark" disabled={busy}>{busy ? "Saving…" : "Submit request"}</button>
  </form>;
}
