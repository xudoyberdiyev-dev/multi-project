import { Controller, Param, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { Product } from '../catalog/products/product.mapper';
import { ProductImageService } from './product-image.service';
import { ImageUpload } from './upload';
import { UploadedBinary } from './uploaded-file';

@Controller('products')
export class ProductImageController {
  constructor(private readonly images: ProductImageService) {}

  /** FR-KAT-06: mahsulot rasmi (multipart `file`, PNG/JPEG/WebP, ≤ 5 MB). */
  @Put(':id/image')
  @RequirePermission('catalog.manage')
  @UseInterceptors(ImageUpload())
  upload(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @UploadedFile() file: UploadedBinary | undefined,
  ): Promise<Product> {
    return this.images.upload(user, id, file);
  }
}
