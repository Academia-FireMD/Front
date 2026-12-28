import { inject } from '@angular/core';
import { CanActivateFn, ResolveFn, Router, UrlTree } from '@angular/router';
import { Store } from '@ngrx/store';
import { catchError, filter, map, of, take, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { usuarioIdDeSubject } from '../../cursos/services/hidraulica-interactivo.service';
import { AppConfigService } from '../../services/app-config.service';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { ModuloApp } from '../../shared/models/modulo-app.enum';
import { Rol } from '../../shared/models/user.model';
import { esAdminOSuperior } from '../../shared/utils/rol.utils';
import { selectCurrentUser } from '../../store/user/user.selectors';
import { puedeAbrirTemario, RUTA_PREVIA_LIBRILLOS } from './previa-librillos';

export const previaLibrillosGuard: CanActivateFn = (ruta) => {
  const router = inject(Router);
  const config = inject(AppConfigService);
  const auth = inject(AuthService);
  const usuarios = inject(UserService);
  const sesion = auth.sessionSnapshot();
  const perfil = router.createUrlTree(['/app/profile']);
  // Producción no tiene pantalla de «acceso denegado»: se vuelve al perfil.
  const denegado = perfil;
  if (!config.isModuloHabilitado(ModuloApp.DOCUMENTACION)) return denegado;

  return usuarios.getCurrentUser$().pipe(
    timeout(12000),
    map(({ rol }) => {
      if (!auth.isSessionCurrent(sesion)) return denegado;
      if (esAdminOSuperior(rol) && !ruta.queryParamMap.has('doc')) {
        const temaId = usuarioIdDeSubject(ruta.queryParamMap.get('tema'));
        return router.createUrlTree(['/app/documentacion'], {
          queryParams: temaId ? { temaId } : undefined,
        });
      }
      return rol === Rol.ALUMNO || esAdminOSuperior(rol) || denegado;
    }),
    catchError(() => of(perfil)),
  );
};

// La elección de la API de lectura usa el rol verificado por el servidor.
export const previaAdminResolver: ResolveFn<boolean> = () => {
  const auth = inject(AuthService);
  const sesion = auth.sessionSnapshot();
  return inject(UserService)
    .getCurrentUser$()
    .pipe(
      timeout(12000),
      filter(
        ({ rol }) =>
          auth.isSessionCurrent(sesion) &&
          (rol === Rol.ALUMNO || esAdminOSuperior(rol)),
      ),
      map(({ rol }) => esAdminOSuperior(rol)),
    );
};

/** Con acceso al Temario lleva a `destino`; si no, deja la ruta como está. */
function redirigirAlTemario(destino: (router: Router) => UrlTree) {
  if (!environment.librillosMenu) return true;

  const config = inject(AppConfigService);
  if (
    !config.isModuloHabilitado(ModuloApp.DOCUMENTACION) ||
    !config.isModuloHabilitado(ModuloApp.LIBRILLOS)
  )
    return true;

  const auth = inject(AuthService);
  const sesion = auth.sessionSnapshot();
  const id = usuarioIdDeSubject(sesion.sub);
  if (id === null) return true;
  const url = destino(inject(Router));
  return inject(Store)
    .select(selectCurrentUser)
    .pipe(
      filter((usuario) => usuario?.id === id),
      take(1),
      timeout(12000),
      map((usuario) =>
        auth.isSessionCurrent(sesion) &&
        puedeAbrirTemario(usuario, config.estadoModulos())
          ? url
          : true,
      ),
      catchError(() => of(true)),
    );
}

// Se ejecuta después de las guardas de acceso de Documentación.
export const documentacionAlumnoGuard: CanActivateFn = (ruta) =>
  redirigirAlTemario((router) =>
    router.createUrlTree([RUTA_PREVIA_LIBRILLOS], {
      queryParams: { ...ruta.queryParams, vista: 'documentos' },
      fragment: ruta.fragment ?? undefined,
    }),
  );

// El enlace de la antigua edición interactiva acaba en la vista única.
export const edicionEnLibrilloGuard: CanActivateFn = (ruta) =>
  redirigirAlTemario((router) => {
    const { tema, pagina, referencia } = ruta.queryParams;
    return router.createUrlTree([RUTA_PREVIA_LIBRILLOS], {
      queryParams: {
        tema,
        doc: ruta.paramMap.get('documentoId'),
        vista: 'librillo',
        pagina,
        referencia,
      },
    });
  });
