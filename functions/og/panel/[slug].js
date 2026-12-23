// Share-preview thumbnail for /panel/<slug> links (WhatsApp/Telegram/FB).
import { serveOgImage } from "../../_lib/seo.js";
export const onRequestGet = (context) => serveOgImage(context, "panel");
