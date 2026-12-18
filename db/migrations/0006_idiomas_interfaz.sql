-- Idiomas de la interfaz: español, inglés, francés y portugués de Brasil.
alter table accounts drop constraint if exists accounts_ui_locale_check;
alter table accounts add constraint accounts_ui_locale_check check (ui_locale in ('es', 'en', 'fr', 'pt-BR'));
