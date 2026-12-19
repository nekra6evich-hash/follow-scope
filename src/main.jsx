import React from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import App from "./App.jsx";
import AndroidOcrLab from "./AndroidOcrLab.jsx";
import "./index.css";

const Root = Capacitor.isNativePlatform() ? AndroidOcrLab : App;
createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
