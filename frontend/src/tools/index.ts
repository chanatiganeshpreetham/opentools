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
}
