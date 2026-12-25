// The limits on the page: the sidebar's foot with a row of its own above the controls, and the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { RailFootView } from "@earendil-works/pi-roam/v1/web/coding";
import { Foot } from "./foot.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(RailFootView, Foot, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});
