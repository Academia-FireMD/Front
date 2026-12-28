import { inject, NgModule } from '@angular/core';
import {
  CanDeactivateFn,
  RedirectFunction,
  Router,
  RouterModule,
  Routes,
} from '@angular/router';
import { roleGuard } from '../guards/auth/role.guard';
import { SubscriptionGuard } from '../guards/subscription.guard';
import { SuscripcionTipo } from '../shared/models/subscription.model';
import { moduloGuard } from '../guards/modulo.guard';
import { ModuloApp } from '../shared/models/modulo-app.enum';
import { DocumentationOverviewComponent } from './documentation-overview/documentation-overview.component';
import { ReleaseManagementComponent } from './release-management/release-management.component';
import { environment } from '../../environments/environment';
import { RUTA_PREVIA_LIBRILLOS } from '../estudio/previa/previa-librillos';
import {
  documentacionAlumnoGuard,
  edicionEnLibrilloGuard,
} from '../estudio/previa/previa-librillos.guard';
import type { EstudioWorkspaceComponent } from '../estudio/estudio-workspace.component';

const guardarSalidaEdicion: CanDeactivateFn<EstudioWorkspaceComponent> = async (
  visor,
) => {
  await visor.guardarAntesDeSalir();
  return true;
};

const rutasPrevia: Routes = environment.librillosMenu
  ? [
      {
        path: 'alumno/previa-librillos/estatutos',
        redirectTo: RUTA_PREVIA_LIBRILLOS + '?tema=47&doc=145',
        pathMatch: 'full',
      },
      {
        path: 'alumno/previa-librillos/altura',
        redirectTo: RUTA_PREVIA_LIBRILLOS + '?tema=49&doc=148',
        pathMatch: 'full',
      },
      {
        path: 'alumno/previa-librillos',
        redirectTo: RUTA_PREVIA_LIBRILLOS,
        pathMatch: 'full',
      },
    ]
  : [];

const editorCanonico: RedirectFunction = ({ params, queryParams }) => {
  const { legacy, ...resto } = queryParams;
  return inject(Router).createUrlTree(
    ['/app/documentacion/librillo/editor', params['documentoId']],
    { queryParams: resto },
  );
};
const routes: Routes = [
  ...rutasPrevia,
  {
    path: 'librillo/editor-r12/:documentoId',
    redirectTo: editorCanonico,
    pathMatch: 'full',
  },
  {
    path: 'librillo/editor-comun/:documentoId',
    redirectTo: editorCanonico,
    pathMatch: 'full',
  },
  {
    path: 'librillo/editor/:documentoId',
    title: 'Editar Librillo',
    canActivate: [roleGuard, moduloGuard],
    canDeactivate: [
      (
        editor: import('./librillo-editor-comun.component').LibrilloEditorComunComponent,
      ) => editor.confirmarSalida(),
    ],
    data: {
      expectedRole: 'ADMIN',
      modulo: ModuloApp.DOCUMENTACION,
      requiereFlag: true,
    },
    loadComponent: () =>
      import('./librillo-editor-comun.component').then(
        (m) => m.LibrilloEditorComunComponent,
      ),
  },
  {
    path: 'librillo/aprobacion/:documentoId/:aprobacionId',
    title: 'Revisar publicación del Librillo',
    canActivate: [roleGuard, moduloGuard],
    data: {
      expectedRole: 'ADMIN',
      modulo: ModuloApp.DOCUMENTACION,
      requiereFlag: true,
    },
    loadComponent: () =>
      import('./librillo-aprobacion.component').then(
        (m) => m.LibrilloAprobacionComponent,
      ),
  },
  {
    path: 'alumno/librillo/:documentoId',
    canActivate: [roleGuard, moduloGuard, edicionEnLibrilloGuard],
    canDeactivate: environment.librillosMenu ? [guardarSalidaEdicion] : [],
    title: 'Edición interactiva del Temario',
    data: {
      expectedRole: 'ALUMNO',
      modulo: ModuloApp.LIBRILLOS,
      requiereFlag: true,
      recurso: 'librillo',
    },
    loadComponent: () =>
      import('../estudio/estudio-workspace.component').then(
        (m) => m.EstudioWorkspaceComponent,
      ),
  },
  {
    path: '',
    component: DocumentationOverviewComponent,
    canActivate: [roleGuard],
    title: 'Documentación',
    data: { expectedRole: 'ADMIN', title: 'Documentación' },
  },
  {
    path: 'alumno',
    component: DocumentationOverviewComponent,
    canActivate: [roleGuard, SubscriptionGuard, documentacionAlumnoGuard],
    title: 'Documentación',
    data: {
      expectedRole: 'ALUMNO',
      title: 'Documentación',
      allowedSubscriptions: [
        SuscripcionTipo.BASIC,
        SuscripcionTipo.ADVANCED,
        SuscripcionTipo.PREMIUM,
      ],
    },
  },
  {
    path: 'publicaciones',
    component: ReleaseManagementComponent,
    canActivate: [roleGuard],
    title: 'Gestión de Publicaciones',
    data: { expectedRole: 'ADMIN', title: 'Publicaciones' },
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class DocumentacionRoutingModule {}
