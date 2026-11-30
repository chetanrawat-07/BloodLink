// Dedicated "Donor Assistant" page: the same conversation as the floating widget, full size,
// with a side panel explaining what the assistant can do and how data is handled.
import DonorChat from "../DonorChat.jsx";
import { useLang } from "../i18n.jsx";
import { T, CHAT_LANGS } from "../donorStrings.js";

export default function DonorAssistant({ user }) {
  const { lang } = useLang();
  const L = CHAT_LANGS.some((x) => x.code === lang) ? lang : "en";
  return (
    <div className="dchat-page">
      <div className="panel dchat-page-chat">
        <DonorChat user={user} mode="page" active />
      </div>
      <aside className="panel dchat-page-side">
        <div className="panel-head"><h3>{T(L, "title")}</h3></div>
        <p className="hint" style={{ marginBottom: 10 }}>{T(L, "brandLine")}</p>
        <ul className="dchat-help">
          {["qa_register", "qa_elig", "qa_locate", "qa_book", "qa_camps", "qa_emergency", "qa_history", "qa_faq"].map((k) => <li key={k}>{T(L, k)}</li>)}
        </ul>
        <div className="dchat-disclaimer" role="note">⚕️ {T(L, "disclaimer")}</div>
        <p className="hint" style={{ fontSize: 11.5, marginTop: 10 }}>{T(L, "ui_language")}: English · हिन्दी · ਪੰਜਾਬੀ · اردو</p>
        <p className="hint" style={{ fontSize: 11.5, marginTop: 6 }}>{T(L, "ui_privacy")}</p>
      </aside>
    </div>
  );
}
