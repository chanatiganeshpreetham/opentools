import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

/** Maps backend tool IDs to their UI. The backend registry stays authoritative for metadata. */
export const toolComponents: Record<string, LazyExoticComponent<ComponentType>> = {
  'merge-pdf': lazy(() => import('./MergePdf')),
  'split-pdf': lazy(() => import('./SplitPdf')),
  'rotate-pdf': lazy(() => import('./PageEditTools').then((m) => ({ default: m.RotatePdf }))),
  'reorder-pdf': lazy(() => import('./PageEditTools').then((m) => ({ default: m.ReorderPdf }))),
  'delete-pdf-pages': lazy(() =>
    import('./PageEditTools').then((m) => ({ default: m.DeletePdfPages })),
  ),
  'pdf-to-images': lazy(() => import('./PdfToImages')),
  'images-to-pdf': lazy(() => import('./ImagesToPdf')),
  'optimize-pdf': lazy(() => import('./OptimizePdf')),
  'compress-image': lazy(() => import('./image/CompressImage')),
  'resize-image': lazy(() => import('./image/ResizeImage')),
  'crop-image': lazy(() => import('./image/CropImage')),
  'convert-image': lazy(() => import('./image/ConvertImage')),
  'remove-image-metadata': lazy(() => import('./image/RemoveMetadata')),
  'json-formatter': lazy(() => import('./dev/JsonFormatter')),
  'json-to-csv': lazy(() => import('./dev/JsonToCsv')),
  'csv-to-json': lazy(() => import('./dev/CsvToJson')),
  base64: lazy(() => import('./dev/Base64Tool')),
  'url-encode': lazy(() => import('./dev/UrlTool')),
  'uuid-generator': lazy(() => import('./dev/UuidGenerator')),
  'hash-generator': lazy(() => import('./dev/HashGenerator')),
  'text-diff': lazy(() => import('./dev/TextDiff')),
}
