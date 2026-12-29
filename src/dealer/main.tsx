import { installPhotoFallback } from "../lib/photo";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import DealerApp from "./DealerApp";
import { trackFetchActivity } from "../lib/progress";
import { installFieldProblems } from "../lib/fieldProblem";

trackFetchActivity();
installPhotoFallback();

installFieldProblems();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DealerApp />
  </StrictMode>
);
