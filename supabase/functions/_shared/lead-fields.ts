// _shared/lead-fields.ts
// Normaliza as respostas de um lead da Meta para os papéis de identidade
// (name/email/phone) e para o mapa `mapped_data`.
//
// Ordem de resolução (o primeiro valor não nulo vence por papel):
//   1. Mapeamento explícito (`field_mappings`):
//        - alvo `name` | `email` | `phone` (papéis fixos, legado); ou
//        - alvo é um campo personalizado cujo `field_type` seja `email`/`phone`.
//   2. Heurística no NOME da pergunta, com sinônimos em PT-BR e EN.
//
// Usado tanto pela captura em tempo real (process-queue) quanto pelo backfill
// dos leads já recebidos (backfill-leads), garantindo uma única regra.
export type MetaFieldData = Array<{ name: string; values?: unknown[] }>;

export type NormalizedLead = {
  email: string | null;
  phone: string | null;
  name: string | null;
  mapped: Record<string, string>;
};

export type IdentityRole = "name" | "email" | "phone";

// Hints em PT-BR e EN. A ordem importa: e-mail é checado antes de telefone
// (evita que variantes com "mail" caiam em outra regra).
const EMAIL_HINTS = ["email", "e-mail", "e mail", "correio", "mail"];
const PHONE_HINTS = ["whatsapp", "telefone", "celular", "fone", "phone", "mobile", "whats", "contato", "tel"];
const NAME_HINTS = ["full name", "full_name", "nome", "name"];

function matches(value: string, hints: string[]): boolean {
  const lower = value.toLowerCase();
  return hints.some((hint) => lower.includes(hint));
}

/** Descobre o papel de identidade a partir do nome da pergunta. */
function roleFromKey(key: string): IdentityRole | null {
  if (matches(key, EMAIL_HINTS)) return "email";
  if (matches(key, PHONE_HINTS)) return "phone";
  if (matches(key, NAME_HINTS)) return "name";
  return null;
}

/** Descobre o papel a partir do alvo do mapeamento (papel fixo ou tipo do campo). */
function roleFromTarget(target: string, fieldTypes: Record<string, string>): IdentityRole | null {
  const lower = target.toLowerCase();
  if (lower === "name" || lower === "email" || lower === "phone") return lower;
  const type = fieldTypes[target]?.toLowerCase();
  if (type === "email") return "email";
  if (type === "phone") return "phone";
  // Campos personalizados sem tipo de identidade caem na heurística do nome.
  return roleFromKey(target);
}

export function normalizeLead(
  fieldData: MetaFieldData | undefined,
  mappings: Record<string, string>,
  fieldTypes: Record<string, string> = {},
): NormalizedLead {
  const raw: Record<string, string> = {};
  for (const field of fieldData ?? []) {
    const value = Array.isArray(field.values)
      ? field.values.length === 1 ? String(field.values[0]) : field.values.join(", ")
      : String(field.values ?? "");
    raw[field.name] = value;
  }

  const mapped: Record<string, string> = {};
  let email: string | null = null;
  let phone: string | null = null;
  let name: string | null = null;

  const assign = (role: IdentityRole | null, value: string) => {
    if (role === "email" && !email) email = value;
    else if (role === "phone" && !phone) phone = value;
    else if (role === "name" && !name) name = value;
  };

  for (const [key, value] of Object.entries(raw)) {
    const target = mappings[key];
    if (target) {
      mapped[target] = value;
      assign(roleFromTarget(target, fieldTypes), value);
      continue;
    }
    mapped[key] = value;
    assign(roleFromKey(key), value);
  }

  return {
    email: email ? email.trim().toLowerCase() : null,
    phone: phone ? phone.replace(/\D/g, "") : null,
    name: name ? name.trim() : null,
    mapped,
  };
}
