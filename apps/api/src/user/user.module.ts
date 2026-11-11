import { Module } from '@nestjs/common';
import { UserController } from './user.controller';
import { UserService } from './user.service';
import { UploadModule } from '../upload/upload.module';
import { NotificationModule } from '../notifications/notification.module';

@Module({
  controllers: [UserController],
  imports: [UploadModule, NotificationModule],
  providers: [UserService],
  exports: [UserService],
})
export class UserModule {}
