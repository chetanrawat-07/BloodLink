import { useAuth } from "./useAuth.js";
import { useToast } from "./Toast.jsx";
import AuthPage from "./AuthPage.jsx";
import Dashboard from "./Dashboard.jsx";
import { DonorAssistantWidget } from "./DonorChat.jsx";
import { NocVerifyPage } from "./views/NocWorkflow.jsx";

export default function App() {
  const auth = useAuth();
  const toast = useToast();
  // public page opened from a NOC's QR code; no login needed
  const verify = location.hash.match(/^#\/verify-noc\/(.+)$/);
  if (verify) return <NocVerifyPage no={decodeURIComponent(verify[1])} />;

  if (!auth.user) {
    return (
      <>
        <AuthPage auth={auth} toast={toast} />
        <DonorAssistantWidget user={null} onSignin={(donorId) => { const r = auth.loginVerifiedDonor(donorId); if (r.ok) toast(r.user.name); }} />
      </>
    );
  }

  return <Dashboard user={auth.user} onLogout={auth.logout} toast={toast} />;
}
