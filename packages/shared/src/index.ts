/**
 * Public entry point of @wandelgang/shared: schemas, types, the faculty list, and pure domain logic.
 * Editable catalog data (canteens, libraries, links, ...) lives only in the server's JSON catalog files (ADR 0004).
 */
export * from './schemas/common.ts';
export * from './schemas/mensa.ts';
export * from './schemas/roomfinder.ts';
export * from './schemas/libraries.ts';
export * from './schemas/timeline.ts';
export * from './schemas/campus.ts';
export * from './schemas/catalog.ts';

export * from './data/faculties.ts';
export * from './data/project.ts';

export * from './domain/openingHours.ts';
export * from './domain/libraryGroups.ts';
export * from './domain/mensaFilter.ts';
export * from './domain/closedDays.ts';
export * from './domain/cinemaSchedule.ts';
export * from './domain/semesterProgress.ts';
export * from './domain/distance.ts';
export * from './domain/searchRank.ts';
export * from './domain/grades.ts';
export * from './domain/icsExport.ts';
export * from './domain/version.ts';
