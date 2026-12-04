import { mAccountDetails, mTafsByAccount } from '$queries/tafs';
import { getSessionUser } from '$server/auth-user';
import { userSubscription } from '$queries/subscriptions';
import { error } from '@sveltejs/kit';

/** @type {import('./$types').PageLoad} */
export async function load({ params, locals }) {
  const account = await mAccountDetails(params.agencyId, params.bureauId, params.accountId);
  if (!account) {
    error(404, 'Unable to find account');
  }

  const user = await getSessionUser(locals);
  const existingSubscription = user
    ? await userSubscription(
        user.email,
        'account',
        `${params.agencyId},${params.bureauId},${params.accountId}`
      )
    : null;

  return {
    account,
    tafsByAccount: await mTafsByAccount(params.agencyId, params.bureauId, params.accountId),

    user,
    existingSubscription,

    pageMeta: {
      title: `Account: ${account.accountTitle} (Bureau: ${account.bureau.agency.budgetAgencyTitle})`,
      breadcrumbs: [
        {
          title: account.bureau.agency.folder.folder,
          url: `/folder/${account.bureau.agency.folder.folderId}`
        },
        {
          title: account.bureau.agency.budgetAgencyTitle,
          url: `/agency/${account.bureau.agency.budgetAgencyTitleId}`
        },
        {
          title: account.bureau.budgetBureauTitle,
          url: `/agency/${account.bureau.agency.budgetAgencyTitleId}/bureau/${account.bureau.budgetBureauTitleId}`
        }
      ]
    }
  };
}
