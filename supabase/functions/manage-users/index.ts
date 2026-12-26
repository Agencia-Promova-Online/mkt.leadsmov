// manage-users — gestão de acesso ao painel.
//   list   : lista os membros do workspace (com e-mail/nome via Auth Admin).
//   create : cria a conta de acesso (Auth) e vincula ao workspace.
//   delete : revoga o acesso (remove o vínculo) e exclui a conta criada.
// Toda ação exige que o chamador seja membro; create/delete exigem owner/admin.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";

type Body = {
  action?: "list" | "create" | "delete";
  workspace_id?: string;
  email?: string;
  password?: string;
  name?: string;
  role?: string;
  user_id?: string;
};

const ROLES = ["owner", "admin", "member"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });
    const callerId = userData.user.id;

    const body = (await req.json().catch(() => ({}))) as Body;
    const workspaceId = body.workspace_id;
    if (!workspaceId) return json({ error: "workspace_id é obrigatório." }, { status: 400 });

    const admin = adminClient();

    const { data: caller } = await admin
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", callerId)
      .maybeSingle();
    if (!caller) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

    if (body.action === "list") {
      const { data: members, error } = await admin
        .from("workspace_members")
        .select("user_id, role, created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true });
      if (error) return json({ error: error.message }, { status: 500 });

      const users = [];
      for (const member of members ?? []) {
        const { data: info } = await admin.auth.admin.getUserById(member.user_id);
        const metadata = (info?.user?.user_metadata ?? {}) as Record<string, unknown>;
        users.push({
          user_id: member.user_id,
          role: member.role,
          created_at: member.created_at,
          email: info?.user?.email ?? null,
          name: (metadata.full_name as string | undefined) ?? (metadata.name as string | undefined) ?? null,
          is_self: member.user_id === callerId,
        });
      }
      return json({ users });
    }

    // Ações de escrita exigem owner/admin.
    const isAdmin = caller.role === "owner" || caller.role === "admin";
    if (!isAdmin) return json({ error: "Apenas owner/admin podem gerenciar usuários." }, { status: 403 });

    if (body.action === "create") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");
      const name = String(body.name ?? "").trim();
      const role = ROLES.includes(body.role ?? "") ? (body.role as string) : "member";
      if (!email || !email.includes("@")) return json({ error: "Informe um e-mail válido." }, { status: 400 });
      if (password.length < 6) return json({ error: "A senha precisa ter ao menos 6 caracteres." }, { status: 400 });

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: name ? { full_name: name } : undefined,
      });
      if (createError || !created?.user) {
        return json({ error: createError?.message ?? "Não foi possível criar o usuário." }, { status: 400 });
      }
      const newUserId = created.user.id;

      const { error: memberError } = await admin
        .from("workspace_members")
        .insert({ workspace_id: workspaceId, user_id: newUserId, role });
      if (memberError) {
        // Desfaz a conta recém-criada para não deixar usuário órfão.
        await admin.auth.admin.deleteUser(newUserId);
        return json({ error: memberError.message }, { status: 500 });
      }

      return json({ user: { user_id: newUserId, email, name: name || null, role, is_self: false } });
    }

    if (body.action === "delete") {
      const userId = String(body.user_id ?? "");
      if (!userId) return json({ error: "user_id é obrigatório." }, { status: 400 });
      if (userId === callerId) return json({ error: "Você não pode remover o próprio acesso." }, { status: 400 });

      const { data: target } = await admin
        .from("workspace_members")
        .select("role")
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId)
        .maybeSingle();
      if (!target) return json({ error: "Usuário não encontrado neste workspace." }, { status: 404 });

      if (target.role === "owner") {
        const { count } = await admin
          .from("workspace_members")
          .select("user_id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("role", "owner");
        if ((count ?? 0) <= 1) return json({ error: "Não é possível remover o último owner." }, { status: 400 });
      }

      const { error: delError } = await admin
        .from("workspace_members")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId);
      if (delError) return json({ error: delError.message }, { status: 500 });

      // Exclui também a conta de acesso criada para o sistema.
      await admin.auth.admin.deleteUser(userId);

      return json({ success: true });
    }

    return json({ error: "Ação inválida." }, { status: 400 });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
});
