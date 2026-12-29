-- Permite que un alumno inactivo por falta de pago suba la foto del comprobante (29/12/2026)
create or replace function public.alumno_aprobado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from alumnos where lower(email) = lower(auth.jwt() ->> 'email') and not pendiente);
$$;
revoke execute on function public.alumno_aprobado() from public, anon;
grant execute on function public.alumno_aprobado() to authenticated;

alter policy "comprobante alumno sube" on storage.objects
  with check (bucket_id = 'archivos' and public.alumno_aprobado()
    and lower(storage.extension(name)) = any (array['jpg','jpeg','png','webp','pdf'])
    and (storage.foldername(name))[1] = public.mi_alumno_id()::text
    and (storage.foldername(name))[2] = 'comprobantes');
