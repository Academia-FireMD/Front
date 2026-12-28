import { ResumenR12 } from '../../estudio/estudio-resumen-r12';
import { Location, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { firstValueFrom } from 'rxjs';
import { RUTA_PREVIA_LIBRILLOS } from '../../estudio/previa/previa-librillos';
import {
  ConteoLibrillo,
  esPreparado,
  etiquetaAccion,
  seAbreEnLibrillo,
  textoConteo,
} from '../../estudio/previa/librillo-ficha';
import {
  DocumentoBiblioteca,
  tituloDeBiblioteca,
} from '../../estudio/previa/temario-librillo';
import { UserService } from '../../services/user.service';
import { DocumentoTemario } from '../../shared/models/documentacion.model';
import { buildDocumentDownloadFileName } from '../../shared/utils/document-download-file-name';
import { DocumentosService } from '../services/documentacion.service';

@Component({
  selector: 'app-documentos-del-tema',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet, ButtonModule, TooltipModule],
  templateUrl: './documentos-del-tema.component.html',
  styleUrl: './documentos-del-tema.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentosDelTemaComponent {
  readonly documentos = input.required<readonly DocumentoTemario[]>();
  readonly temaId = input<number>();
  readonly resumenesR12 = input<Readonly<Record<number, ResumenR12>>>({});
  readonly conteos = input<Readonly<Record<number, ConteoLibrillo>>>({});
  readonly biblioteca = input<ReadonlyMap<number, DocumentoBiblioteca>>();
  readonly modoTemario = input(false);
  readonly librillosActivos = input(false);
  readonly librilloTemarioActivo = input(false);
  readonly abrirLibrillo = output<number>();

  readonly rutaTemario = RUTA_PREVIA_LIBRILLOS;
  readonly esPreparado = esPreparado;
  readonly tituloDeBiblioteca = tituloDeBiblioteca;
  readonly textoConteo = textoConteo;
  readonly etiquetaAccion = etiquetaAccion;
  private readonly service = inject(DocumentosService);
  private readonly userService = inject(UserService);
  private readonly toast = inject(ToastrService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  seAbre(documento: DocumentoTemario) {
    return seAbreEnLibrillo(documento, this.librillosActivos());
  }

  // Página antigua de Documentación: botón «Abrir Librillo».
  tieneEdicion(documento: DocumentoTemario) {
    if (!this.librillosActivos() || !documento.librillo) return false;
    return this.librilloTemarioActivo()
      ? this.seAbre(documento)
      : documento.isDownloadable || esPreparado(documento);
  }

  hayEdiciones() {
    return this.documentos().some((documento) => this.tieneEdicion(documento));
  }

  enlaceLibrillo(documento: DocumentoTemario) {
    const tema = this.biblioteca()?.get(documento.id)?.tema.id ?? this.temaId();
    if (this.modoTemario() || this.librilloTemarioActivo())
      return this.router.createUrlTree([RUTA_PREVIA_LIBRILLOS], {
        queryParams: { tema, doc: documento.id, vista: 'librillo' },
      });
    return this.router.createUrlTree(
      ['/app/documentacion/alumno/librillo', documento.id],
      { queryParams: { tema } },
    );
  }

  hrefLibrillo(documento: DocumentoTemario) {
    return this.location.prepareExternalUrl(
      this.router.serializeUrl(this.enlaceLibrillo(documento)),
    );
  }

  abrir(evento: MouseEvent, documento: DocumentoTemario) {
    if (
      evento.button !== 0 ||
      evento.ctrlKey ||
      evento.shiftKey ||
      evento.altKey ||
      evento.metaKey
    )
      return;
    evento.preventDefault();
    if (!this.documentos().includes(documento) || !this.seAbre(documento))
      return;
    this.abrirLibrillo.emit(documento.id);
    void this.verDocumentoAlumno(documento);
  }

  async descargarDocumentoAlumno(documento: DocumentoTemario) {
    if (!this.documentos().includes(documento) || !documento.isDownloadable) {
      this.toast.warning('No tienes permiso para descargar este documento');
      return;
    }

    if (documento.requireWatermark) {
      try {
        const usuario = await firstValueFrom(
          this.userService.getCurrentUser$(),
        );
        if (!usuario.nombre || !usuario.apellidos || !usuario.dni) {
          this.toast.error(
            'Para descargar este documento debes completar tu perfil con nombre, apellidos y DNI/NIE',
            'Datos incompletos',
          );
          return;
        }
      } catch (err) {
        console.error('Error al validar usuario:', err);
        return;
      }
    }

    try {
      await firstValueFrom(this.service.markAsSeen$(documento.id));
    } catch (err) {
      console.warn('Error al marcar como visto:', err);
    }

    try {
      this.toast.info('Descargando documento...');
      const blob = await firstValueFrom(
        this.service.downloadWithWatermark$(documento.id),
      );
      const url = window.URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = buildDocumentDownloadFileName(
        documento.identificador,
        documento.fileName,
      );
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      this.toast.success('Documento descargado correctamente');
      documento.isNew = false;
      this.changeDetector.markForCheck();
    } catch (error) {
      console.error('Error al descargar:', error);
    }
  }

  async verDocumentoAlumno(documento: DocumentoTemario) {
    if (!this.documentos().includes(documento)) return;
    try {
      await firstValueFrom(this.service.markAsSeen$(documento.id));
      documento.isNew = false;
      this.changeDetector.markForCheck();
    } catch (err) {
      console.warn('Error al marcar como visto:', err);
    }
  }
}
