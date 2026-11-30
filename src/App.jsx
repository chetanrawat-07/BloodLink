import { useAuth } from "./useAuth.js";
import { useToast } from "./Toast.jsx";
import AuthPage from "./AuthPage.jsx";
import Dashboard from "./Dashboard.jsx";
import { DonorAssistantWidget } from "./DonorChat.jsx";

export default function App() {
  const auth = useAuth();
  const toast = useToast();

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
