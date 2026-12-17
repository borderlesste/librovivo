# Certificados

Guarda aquí el certificado raíz SSL de Supabase como `supabase-ca.crt`
(Supabase → Database settings → SSL Configuration → Download certificate).
Es un certificado público de la autoridad de Supabase, no un secreto.
`.env` lo referencia con `DATABASE_SSL_ROOT_CERT=certs/supabase-ca.crt`.
