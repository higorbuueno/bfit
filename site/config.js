// Configuração do site.
// Sem Supabase (campos vazios): modo local, com perfis no próprio aparelho.
// Com Supabase: login por e-mail e senha, dados na nuvem e sincronizados entre aparelhos.
// SUPABASE_KEY é a "Publishable key" (sb_publishable_...), que é pública por definição;
// quem protege os dados é o RLS (veja supabase/schema.sql). NUNCA use a "Secret key" (sb_secret_...).
export const CONFIG = {
  SUPABASE_URL: "https://djrvxonskcxpfddlhiqt.supabase.co",
  SUPABASE_KEY: "sb_publishable_Djlv6-up6i6nRak0Yp9zHw_NNciLHbd",
};
