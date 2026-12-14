import { Global, Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';
import { ProductImageController } from './product-image.controller';
import { ProductImageService } from './product-image.service';
import { createStorage, FILE_STORAGE } from './storage';

@Global()
@Module({
  imports: [CatalogModule],
  controllers: [FilesController, ProductImageController],
  providers: [
    { provide: FILE_STORAGE, useFactory: () => createStorage() },
    FilesService,
    ProductImageService,
  ],
  exports: [FilesService, FILE_STORAGE],
})
export class FilesModule {}
