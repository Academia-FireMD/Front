import { ParamMap } from '@angular/router';
import { usuarioIdDeSubject } from '../../cursos/services/hidraulica-interactivo.service';
import {
  DocumentoTemario,
  ModuloTemario,
} from '../../shared/models/documentacion.model';
import { Tema } from '../../shared/models/pregunta.model';
import { slugify } from '../../shared/utils/slugify.util';
import { esPreparado, pdfDisponible } from './librillo-ficha';

export { pdfDisponible };

export interface TemaLibrillo {
  id: number;
  etiqueta: string;
  titulo: string;
  descripcion?: string;
  modulo: string;
  enBanco: boolean;
  documentos: DocumentoTemario[];
}

export interface DocumentoBiblioteca {
  documento: DocumentoTemario;
  tema: Pick<TemaLibrillo, 'id' | 'titulo' | 'etiqueta'>;
  titulo: string;
  textoBusqueda: string;
}

function normalizarBusqueda(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function crearBibliotecaDocumentos(arbol: ModuloTemario[]) {
  const biblioteca = new Map<number, DocumentoBiblioteca>();
  for (const modulo of arbol) {
    for (const { id, numero, descripcion, documentos } of modulo.temas) {
      const titulo = tituloTema(numero, descripcion);
      const tema = { id, titulo, etiqueta: `${modulo.nombre} / ${titulo}` };
      for (const documento of documentos) {
        if (biblioteca.has(documento.id)) continue;
        biblioteca.set(documento.id, {
          documento,
          tema,
          titulo: tituloDeBiblioteca(documento, descripcion),
          textoBusqueda: normalizarBusqueda(
            [
              documento.identificador,
              documento.descripcion,
              documento.fileName,
              documento.librillo?.titulo,
              titulo,
              modulo.nombre,
            ].join(' '),
          ),
        });
      }
    }
  }
  return biblioteca;
}

export function agruparBibliotecaDocumentos(
  arbol: readonly ModuloTemario[],
  documentos: readonly DocumentoTemario[],
) {
  const coincidencias = new Set(documentos.map(({ id }) => id));
  return arbol.flatMap((modulo) => {
    const temas = modulo.temas.flatMap((tema) => {
      const visibles = tema.documentos.filter(({ id }) =>
        coincidencias.has(id),
      );
      return visibles.length
        ? [
            {
              ...tema,
              titulo: tituloTema(tema.numero, tema.descripcion),
              documentos: ordenarDocumentos(visibles),
            },
          ]
        : [];
    });
    return temas.length
      ? [
          {
            ...modulo,
            temas,
            cantidad: temas.reduce(
              (total, tema) => total + tema.documentos.length,
              0,
            ),
          },
        ]
      : [];
  });
}

export function agruparBibliotecaPorOposicion<
  T extends { relevancia?: string[] },
>(modulos: T[], oposiciones: string[]) {
  if (!modulos.length) return [];
  const activas = [...new Set(oposiciones)];
  if (!activas.length || !modulos.some((m) => m.relevancia?.length))
    return [{ id: '', modulos }];
  return activas
    .map((id) => ({
      id,
      modulos: modulos.filter((modulo) => {
        const disponibles = activas.filter((op) =>
          modulo.relevancia?.includes(op),
        );
        return disponibles.length === 0 || disponibles.includes(id);
      }),
    }))
    .filter((grupo) => grupo.modulos.length);
}

export function filtrarBibliotecaDocumentos(
  biblioteca: ReadonlyMap<number, DocumentoBiblioteca>,
  busqueda: string,
) {
  const palabras = normalizarBusqueda(busqueda).match(/\S+/g) ?? [];
  return [...biblioteca.values()]
    .filter(({ textoBusqueda }) =>
      palabras.every((palabra) => textoBusqueda.includes(palabra)),
    )
    .map(({ documento }) => documento);
}

export function tituloDeBiblioteca(
  documento: DocumentoTemario,
  descripcionTema?: string,
) {
  const librillo = documento.librillo?.titulo?.trim();
  if (librillo) return librillo;
  const nombre = documento.identificador?.trim();
  const descripcion = documento.descripcion?.trim();
  if (nombre && !/^tema\s+\d+(?:[.-]\d+)*$/i.test(nombre)) {
    const tema = slugify(descripcionTema ?? '');
    const ultimoSegmento = nombre.split(/[_/|·]|\s[-–—]\s/).pop() ?? nombre;
    return tema && descripcion && slugify(ultimoSegmento) === tema
      ? descripcion
      : nombre;
  }
  return descripcion || documento.fileName?.trim() || nombre || 'Documento';
}

export function crearTemarioLibrillo(
  temas: Tema[],
  arbolDocumental: ModuloTemario[],
): TemaLibrillo[] {
  const catalogo = new Map<number, TemaLibrillo>();

  for (const { id, numero, descripcion, modulo } of temas) {
    const titulo = tituloTema(numero, descripcion);
    const nombre = modulo?.nombre || 'Otros temas';
    catalogo.set(id, {
      id,
      etiqueta: modulo?.nombre ? `${nombre} / ${titulo}` : titulo,
      titulo,
      descripcion,
      modulo: nombre,
      enBanco: true,
      documentos: [],
    });
  }

  for (const modulo of arbolDocumental) {
    for (const { id, numero, descripcion, documentos } of modulo.temas) {
      const titulo = tituloTema(numero, descripcion);
      const anterior = catalogo.get(id);
      const porId = new Map(anterior?.documentos.map((doc) => [doc.id, doc]));
      for (const doc of documentos) porId.set(doc.id, doc);
      catalogo.set(id, {
        id,
        etiqueta: `${modulo.nombre} / ${titulo}`,
        titulo,
        descripcion,
        modulo: modulo.nombre,
        enBanco: anterior?.enBanco ?? false,
        documentos: [...porId.values()],
      });
    }
  }

  return [...catalogo.values()].map((tema) => ({
    ...tema,
    documentos: ordenarDocumentos(tema.documentos),
  }));
}

/** Preparados primero, por su orden; el resto conserva el que traía. */
function ordenarDocumentos(documentos: readonly DocumentoTemario[]) {
  const posicion = (documento: DocumentoTemario) =>
    esPreparado(documento)
      ? (documento.librillo?.orden ?? Number.MAX_SAFE_INTEGER)
      : Infinity;
  return [...documentos].sort((a, b) => {
    const [primero, segundo] = [posicion(a), posicion(b)];
    return primero === segundo ? 0 : primero - segundo;
  });
}

function tituloTema(numero: number | string, descripcion?: string) {
  return descripcion ? `${numero} · ${descripcion}` : `Tema ${numero}`;
}

export function seleccionLibrillo(temas: TemaLibrillo[], params: ParamMap) {
  const temaId = usuarioIdDeSubject(params.get('tema'));
  const documentoId = usuarioIdDeSubject(params.get('doc'));
  const tema = params.has('tema')
    ? temas.find(({ id }) => id === temaId)
    : temas.find(({ documentos }) =>
        documentos.some(({ id }) => id === documentoId),
      );
  const documentos = tema?.documentos ?? [];
  const documento = params.has('doc')
    ? documentos.find(({ id }) => id === documentoId)
    : (documentos.find(
        (doc) =>
          !!doc.librillo &&
          (pdfDisponible(doc) || doc.librillo.edicion === 'R12'),
      ) ?? documentos.find(pdfDisponible));

  return {
    tema,
    documento,
    temaInaccesible: !tema && (params.has('tema') || params.has('doc')),
    documentoInaccesible: !!tema && params.has('doc') && !documento,
  };
}
