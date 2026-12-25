// The look is stylesheets only: values over the brand's tokens, then the few places whose shape changes. Nothing of Pi
// Roam's is replaced, so switching the plugin off gives its own look back at once.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import "./tokens.css";
import "./sidebar.css";
import "./panel.css";
import "./transcript.css";
import "./floating.css";
import "./phone.css";
import "./home.css";

export default defineFacet(() => {});
