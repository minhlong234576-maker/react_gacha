import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/style.css";
import "./styles/voxel.css";
import "./styles/intro.css";
import "./styles/roulette.css";
import "./styles/chatbot.css";
import "./styles/landing.css";
import "./styles/app.css";
import "./styles/motion-upgrade.css";
import "./styles/memories.css";
import "./styles/profile.css";
import "./styles/chat.css";
import "./styles/utilities.css";
import "./styles/theme-rose-void.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

