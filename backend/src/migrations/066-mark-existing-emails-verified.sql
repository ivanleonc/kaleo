-- 066: Da por verificados los correos de las cuentas existentes.
-- Hasta ahora el registro no enviaba verificación, así que todas las cuentas
-- creadas así quedaron con email_verified = FALSE sin forma de corregirlo.
-- Desde esta versión la verificación aplica a cuentas nuevas; las que ya
-- trabajan en Kaleo no deben recibir avisos de golpe.
-- Re-ejecutable: solo toca filas todavía sin verificar.

UPDATE users
   SET email_verified = TRUE
 WHERE email_verified IS DISTINCT FROM TRUE
   AND deleted_at IS NULL;
