-- Decisión del dueño (17-12-2026): el anuncio de la Biblioteca sostiene el servicio gratuito y no se
-- puede apagar. Siempre es no personalizado; la única excepción es la audiencia menor o sin confirmar.
update accounts set ad_privacy = 'non_personalized' where ad_privacy <> 'non_personalized';
alter table accounts alter column ad_privacy set default 'non_personalized';
