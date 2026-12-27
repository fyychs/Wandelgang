/**
 * Zod schemas for the LMU Roomfinder index: streets, buildings, floors, and rooms.
 */
import { z } from 'zod';
import { CoordinatesSchema, HttpsUrlSchema } from './common.ts';

export const StreetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
});
export type Street = z.infer<typeof StreetSchema>;

export const FloorSummarySchema = z.object({
  id: z.string().min(1),
  buildingPartId: z.string().min(1),
  level: z.string().min(1),
  name: z.string().min(1),
  mapUri: z.string(),
  roomCount: z.number().int().nonnegative(),
});
export type FloorSummary = z.infer<typeof FloorSummarySchema>;

export const BuildingSummarySchema = z.object({
  id: z.string().min(1),
  buildingCode: z.string().min(1),
  streetId: z.string().min(1),
  streetName: z.string().min(1),
  title: z.string().min(1),
  aliases: z.array(z.string()),
  address: z.string().min(1),
  coordinates: CoordinatesSchema,
  floorCount: z.number().int().nonnegative(),
  roomCount: z.number().int().nonnegative(),
  roomfinderUrl: HttpsUrlSchema.optional(),
});
export type BuildingSummary = z.infer<typeof BuildingSummarySchema>;

export const RoomSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  floorId: z.string().min(1),
  floorLevel: z.string().min(1),
  floorName: z.string().min(1),
  buildingPartId: z.string().min(1),
  buildingTitle: z.string().min(1),
  roomfinderUrl: HttpsUrlSchema,
});
export type Room = z.infer<typeof RoomSchema>;

export const BuildingDetailSchema = BuildingSummarySchema.extend({
  floors: z.array(
    FloorSummarySchema.extend({
      rooms: z.array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          roomfinderUrl: HttpsUrlSchema,
        })
      ),
    })
  ),
});
export type BuildingDetail = z.infer<typeof BuildingDetailSchema>;

export const RoomfinderBuildingsResponseSchema = z.object({
  buildings: z.array(BuildingSummarySchema),
  totalBuildings: z.number().int().nonnegative(),
  totalRooms: z.number().int().nonnegative(),
});
export type RoomfinderBuildingsResponse = z.infer<typeof RoomfinderBuildingsResponseSchema>;

export const RoomSearchResponseSchema = z.object({
  query: z.string(),
  buildings: z.array(BuildingSummarySchema),
  rooms: z.array(RoomSchema),
});
export type RoomSearchResponse = z.infer<typeof RoomSearchResponseSchema>;
