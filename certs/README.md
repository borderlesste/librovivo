# Certificados

Guarda aquí el certificado raíz SSL de Supabase con su nombre original, `prod-ca-2021.crt`
(Supabase → Database settings → SSL Configuration → Download certificate).
Es un certificado público de la autoridad de Supabase, no un secreto.
`.env` lo referencia con `DATABASE_SSL_ROOT_CERT=certs/prod-ca-2021.crt`.
