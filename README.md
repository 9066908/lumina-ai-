# Lumina AI — ChatGPT-Style Chatbot (Vercel + Google Gemini)

A modern, responsive AI chatbot web application built with **HTML, CSS, and JavaScript** on the frontend and **Vercel Serverless Functions** (`api/chat.js`, `api/health.js`) powered by the **Google Gemini API** on the backend.

## Features

- **ChatGPT-Style Interface:** Collapsible sidebar with chat history, welcome screen with starter prompts, clean message bubbles, copy buttons, and typing/loading animation.
- **Responsive Everywhere:** Works on Android phones, iPhones, tablets, and desktop browsers (`100dvh`, safe-area padding, mobile drawer).
- **Light & Dark Mode:** Theme toggle saved in `localStorage`.
- **Secure Serverless Backend:** Uses Vercel Serverless Functions (`api/chat.js`) so `GEMINI_API_KEY` stays in server environment variables and is never exposed in frontend code.
- **Zero Local Server Needed in Production:** Once deployed to Vercel, anyone can open your public `https://...vercel.app` link on any device—even when your laptop is off.

## Project Structure

```text
lumina-ai/
├── api/
│   ├── chat.js         # Vercel serverless function -> Google Gemini API
│   └── health.js       # Health & API key configuration check
├── public/
│   ├── index.html      # Main responsive UI
│   ├── styles.css      # Light/Dark themes & ChatGPT-style layout
│   └── app.js          # Frontend chat logic, history, and Markdown renderer
├── .env.example        # Environment variable template
├── .gitignore
├── package.json
├── test-local.js       # Optional local preview server (not needed on Vercel)
└── vercel.json         # Vercel security headers
```
