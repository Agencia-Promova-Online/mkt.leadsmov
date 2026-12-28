import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";

type Mode = "signin" | "signup" | "forgot";

const TITLES: Record<Mode, string> = {
  signin: "Entrar",
  signup: "Criar conta",
  forgot: "Recuperar senha",
};

const SUBMIT_LABELS: Record<Mode, string> = {
  signin: "Entrar",
  signup: "Criar conta",
  forgot: "Enviar link",
};

export default function Login() {
  const [, setLocation] = useLocation();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Destino após o login (ex.: área que exigia autenticação).
  const redirectTo =
    new URLSearchParams(window.location.search).get("redirect") ?? "/";

  const resetMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInError) throw signInError;
        setLocation(redirectTo);
      } else if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          setLocation(redirectTo);
        } else {
          setNotice(
            "Conta criada. Confirme o e-mail enviado pelo Supabase antes de entrar."
          );
          setMode("signin");
        }
      } else {
        // Recuperação de senha: envia o link de redefinição por e-mail.
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email,
          { redirectTo: `${window.location.origin}/reset-password` }
        );
        if (resetError) throw resetError;
        setNotice(
          "Se o e-mail estiver cadastrado, enviamos um link para redefinir a senha."
        );
        setMode("signin");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na autenticação.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6 rounded-lg border border-border bg-card p-8 shadow-lg">
        <div className="flex flex-col items-center gap-3 text-center">
          <ShieldCheck size={32} className="text-primary" />
          <h1 className="text-xl font-semibold tracking-tight">
            {TITLES[mode]}
          </h1>
          <p className="text-sm text-muted-foreground">
            {mode === "forgot"
              ? "Informe seu e-mail para receber o link de redefinição."
              : "Autenticação via Supabase Auth."}
          </p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={event => setEmail(event.target.value)}
            />
          </div>
          {mode !== "forgot" && (
            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete={
                  mode === "signin" ? "current-password" : "new-password"
                }
                required
                minLength={6}
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
            </div>
          )}

          {mode === "signin" && (
            <div className="text-right">
              <button
                type="button"
                className="text-sm text-muted-foreground underline-offset-4 hover:underline"
                onClick={() => resetMode("forgot")}
              >
                Esqueci minha senha
              </button>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
          {notice && <p className="text-sm text-muted-foreground">{notice}</p>}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {SUBMIT_LABELS[mode]}
          </Button>
        </form>

        <button
          type="button"
          className="w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
          onClick={() => resetMode(mode === "forgot" ? "signin" : mode === "signin" ? "signup" : "signin")}
        >
          {mode === "forgot"
            ? "Voltar para o login"
            : mode === "signin"
              ? "Não tem conta? Criar uma"
              : "Já tem conta? Entrar"}
        </button>
      </div>
    </div>
  );
}
