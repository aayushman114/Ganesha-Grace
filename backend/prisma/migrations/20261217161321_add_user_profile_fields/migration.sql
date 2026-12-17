-- AlterTable
ALTER TABLE `user` ADD COLUMN `address` VARCHAR(500) NULL,
    ADD COLUMN `city` VARCHAR(100) NULL,
    ADD COLUMN `country` VARCHAR(100) NULL DEFAULT 'Nepal',
    ADD COLUMN `phone` VARCHAR(20) NULL,
    ADD COLUMN `postalCode` VARCHAR(20) NULL,
    ADD COLUMN `profileImageUrl` VARCHAR(500) NULL,
    ADD COLUMN `state` VARCHAR(100) NULL;

-- RenameIndex
ALTER TABLE `user` RENAME INDEX `User_email_key` TO `user_email_key`;
