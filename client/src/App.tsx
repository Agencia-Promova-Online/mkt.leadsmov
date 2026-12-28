import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/_core/hooks/useAuth";
import { Loader2 } from "lucide-react";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import LeadHistoryView from "./pages/LeadHistoryView";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import SharedView from "./pages/SharedView";

function Router() {
  return (
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/reset-password" component={ResetPassword} />
      <Route path="/share/:token" component={SharedView} />
      <Route path="/lead/:id" component={LeadHistoryView} />
      <Route path="/" component={Home} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

/** Rotas acessíveis sem autenticação. */
function isPublicRoute(location: string) {
  return location === "/login" || location === "/reset-password" || location.startsWith("/share/");
}

function LoadingSplash() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <span className="text-sm">Validando acesso…</span>
      </div>
    </div>
  );
}

/**
 * Protege o sistema inteiro: sem sessão do Supabase, qualquer rota privada
 * redireciona para `/login` (preservando o destino em `?redirect=`).
 * As rotas públicas (`/login` e links de cliente `/share/:token`) seguem abertas.
 */
function AuthGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  const [location] = useLocation();

  if (loading) return <LoadingSplash />;

  const isPublic = isPublicRoute(location);

  if (!isAuthenticated && !isPublic) {
    const redirect = `${location}${typeof window !== "undefined" ? window.location.search : ""}`;
    return <Redirect to={`/login?redirect=${encodeURIComponent(redirect)}`} />;
  }

  if (isAuthenticated && location === "/login") {
    const redirectParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("redirect")
        : null;
    const target = redirectParam && redirectParam !== "/login" ? redirectParam : "/";
    return <Redirect to={target} />;
  }

  return <>{children}</>;
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <AuthGate>
            <Router />
          </AuthGate>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
