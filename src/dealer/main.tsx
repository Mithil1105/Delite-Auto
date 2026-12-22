import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import DealerApp from "./DealerApp";
import { trackFetchActivity } from "../lib/progress";
import { installFieldProblems } from "../lib/fieldProblem";

trackFetchActivity();

installFieldProblems();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DealerApp />
  </StrictMode>
);
