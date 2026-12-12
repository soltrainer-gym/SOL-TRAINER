-- Alumno inactivo a los 10 días de cuota vencida (12/12/2026)
alter table public.alumnos add column if not exists inactivo_deuda date;

-- Si el alumno vuelve a quedar activo (pago registrado o la profe lo reactiva), se borra la marca.
create or replace function public.limpiar_inactivo_deuda() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.activo and new.inactivo_deuda is not null then new.inactivo_deuda := null; end if;
  return new;
end $$;
drop trigger if exists limpiar_inactivo_deuda on public.alumnos;
create trigger limpiar_inactivo_deuda before update on public.alumnos
  for each row execute function public.limpiar_inactivo_deuda();

-- Al registrar un pago, si estaba inactivo por falta de pago, se reactiva solo.
create or replace function public.registrar_pago(p_alumno uuid, p_monto integer, p_fecha date, p_medio text, p_meses integer)
returns date language plpgsql security definer set search_path = public as $$
declare v_vence date; v_desde date; v_hasta date;
begin
  if not soy_admin() then raise exception 'Solo el administrador puede registrar pagos'; end if;
  select vence into v_vence from alumnos where id = p_alumno for update;
  v_desde := case when v_vence is not null and v_vence >= p_fecha then v_vence else p_fecha end;
  v_hasta := (v_desde + make_interval(months => p_meses))::date;
  insert into pagos (alumno_id, monto, fecha, medio, meses, desde, hasta, vence_anterior)
    values (p_alumno, p_monto, p_fecha, p_medio, p_meses, v_desde, v_hasta, v_vence);
  update alumnos set vence = v_hasta,
    activo = case when inactivo_deuda is not null then true else activo end
    where id = p_alumno;
  return v_hasta;
end $$;

-- La ficha del alumno ahora dice si quedó inactivo por falta de pago.
create or replace function public.mi_ficha() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', a.id, 'nombre', a.nombre, 'plan', a.plan, 'cuota', a.cuota, 'vence', a.vence,
    'activo', a.activo, 'inactivo_deuda', a.inactivo_deuda, 'pendiente', a.pendiente,
    'nacimiento', a.nacimiento, 'salud', a.salud, 'rutina', a.rutina,
    'rutina_actualizada', a.rutina_actualizada,
    'asistencias_30', (select count(*) from asistencias s where s.alumno_id = a.id and s.fecha >= current_date - 30),
    'ultimos_pagos', coalesce((select json_agg(p order by p.fecha desc) from
        (select fecha, monto, hasta from pagos where alumno_id = a.id order by fecha desc limit 6) p), '[]'::json)
  )
  from alumnos a
  where lower(a.email) = lower(auth.jwt() ->> 'email')
  limit 1;
$$;
