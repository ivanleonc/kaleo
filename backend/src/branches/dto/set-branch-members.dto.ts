import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';

export class SetBranchMembersDto {
  @ApiProperty({ type: [String], description: 'Usuarios que forman el equipo de la sede' })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true, message: 'Cada usuario debe ser un UUID válido' })
  userIds!: string[];
}
