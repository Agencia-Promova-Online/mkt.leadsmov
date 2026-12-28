import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";

/**
 * Página de redefinição de senha. É o destino do link enviado por e-mail pela
 * área de Login ("Esqueci minha senha"). O supabase-js (detectSessionInUrl)
 * troca o token de recuperação por uma sessão; a partir dela o usuário define a
 * nova senha via updateUser.
 */
export default function ResetPassword() {
  const [, setLocation] = useLocation();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // PASSWORD_RECOVERY é disparado quando o supabase-js processa o token do
    // link. getSession cobre o caso de a sessão já estar pronta no primeiro render.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setRecovery(true);
    });
    void supabase.auth.getSession().then(({ data: sessionData }) => {
      setRecovery(Boolean(sessionData.session));
      setChecking(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("A senha deve ter ao menos 6 caracteres.");
      return;
    }
    if (password !== confirm) {
      setError("As senhas não coincidem.");
      return;
    }
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setDone(true);
      // Encerra a sessão de recuperação para exigir um novo login.
      await supabase.auth.signOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao redefinir a senha.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6 rounded-lg border border-border bg-card p-8 shadow-lg">
        <div className="flex flex-col items-center gap-3 text-center">
          <ShieldCheck size={32} className="text-primary" />
          <h1 className="text-xl font-semibold tracking-tight">Redefinir senha</h1>
          <p className="text-sm text-muted-foreground">
            Defina uma nova senha para acessar o painel.
          </p>
        </div>

        {checking ? (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Validando link…
          </p>
        ) : done ? (
          <div className="space-y-4 text-center">
            <p className="flex items-center justify-center gap-2 text-sm text-emerald-500">
              <CheckCircle2 className="h-4 w-4" /> Senha redefinida com sucesso.
            </p>
            <Button className="w-full" onClick={() => setLocation("/login")}>
              Ir para o login
            </Button>
          </div>
        ) : !recovery ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-destructive">
              Link inválido ou expirado. Solicite um novo link de recuperação.
            </p>
            <Button className="w-full" onClick={() => setLocation("/login")}>
              Voltar para o login
            </Button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <Label htmlFor="password">Nova senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">Confirmar nova senha</Label>
              <Input
                id="confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirm}
                onChange={event => setConfirm(event.target.value)}
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Redefinir senha
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
