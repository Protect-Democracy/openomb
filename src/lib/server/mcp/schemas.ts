/**
 * Shared zod input schemas for MCP tools, so the same kind of id is
 * validated the same way everywhere.
 * @module
 */
import * as z from 'zod';

/** File id, e.g. from a search result or an openomb.org/file/<fileId> URL. */
export const fileIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/, 'Invalid file id')
  .describe('OpenOMB file id, e.g. from a search result or an openomb.org/file/<fileId> URL.');

/**
 * Agency, bureau, account, and approver ids are lowercase slugs of their
 * titles (`dbId()` in `$server/utilities`), as used in OpenOMB URLs.
 */
export const slugIdSchema = z.string().regex(/^[a-z0-9-]{1,200}$/, 'Invalid id');

export const agencyIdSchema = slugIdSchema.describe(
  'Agency id as used in OpenOMB URLs, e.g. "department-of-homeland-security" (openomb.org/agency/<agencyId>). Find ids with browse_agencies.'
);

export const bureauIdSchema = slugIdSchema.describe(
  'Bureau id as used in OpenOMB URLs (openomb.org/agency/<agencyId>/bureau/<bureauId>). Find ids with browse_agencies.'
);

export const accountIdSchema = slugIdSchema.describe(
  'Account id as used in OpenOMB URLs (.../bureau/<bureauId>/account/<accountId>). Find ids with browse_agencies.'
);

export const approverIdSchema = slugIdSchema.describe(
  'Approver id, e.g. from list_approvers or the approverId of a search result.'
);

export const folderIdSchema = slugIdSchema.describe(
  'OMB folder id as used in OpenOMB URLs (openomb.org/folder/<folderId>).'
);

/** A calendar date, as accepted by the API's date parameters. */
export const dateSchema = z.iso.date();
