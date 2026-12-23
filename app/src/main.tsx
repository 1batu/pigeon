import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { embed } from "./share";
import "./style.css";

document.body.classList.toggle("embed", embed);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
