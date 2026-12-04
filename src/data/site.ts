export const site = {
  name: 'Satsplain',
  company: '9nth Dimension',
  cardStatement: '9NTH DIMENSION',
  url: 'https://satsplain.com',
  tagline: 'Crypto, explained calmly.',
  description:
    'Satsplain explains crypto in plain English for beginners, with a source on every factual claim.',
  email: 'stack@satsplain.com',
  repo: 'https://github.com/rogenie/satsplain-site',
  author: 'Satsplain Research Desk',
  policiesUpdated: '2026-12-04',
  locale: 'en-US',
  defaultOg: '/og/default.png',
} as const;

/**
 * Official Satsplain social profiles. They feed Organization sameAs and twitter:site.
 * Add a profile only once the account exists and Goddess Rogenie has confirmed the handle.
 */
export const social = {
  xHandle: '@satsplain',
  profiles: ['https://x.com/satsplain'],
} as const;

/** beehiiv embedded subscribe form for the weekly guide email. */
export const newsletter = {
  provider: 'beehiiv',
  formId: '57477fc2-7a13-4bd5-910a-811e2f6d5cc9',
  loaderUrl: 'https://subscribe-forms.beehiiv.com/v3/loader.js',
  privacyUrl: 'https://www.beehiiv.com/privacy',
} as const;

/**
 * Amazon Associates / Amazon Influencer tracking tag, such as "satsplain-20".
 * Leave it empty until Goddess Rogenie provides it. While it is empty, any article
 * that uses <AmazonLink /> fails the quality gate, and the policy pages keep saying
 * "no affiliate links". See docs/copy-style.md, "Amazon affiliate links".
 */
const amazonAssociateTag: string = 'satsplain-20';

export const amazon = {
  tag: amazonAssociateTag,
  enabled: /^[a-z0-9][a-z0-9-]*-2\d$/.test(amazonAssociateTag),
  /** Amazon's Operating Agreement requires this exact sentence. Do not reword it. */
  associateStatement: 'As an Amazon Associate I earn from qualifying purchases.',
  /**
   * Hardware wallets Goddess Rogenie chose to promote (Dec 4, 2026). Only these ASINs may use
   * kind="hardware-wallet", and only in the wallets-and-security and buying-and-apps pillars.
   * Books (kind="book") need no list entry.
   */
  approvedProducts: [
    {
      asin: 'B07M6R4NK3',
      name: 'Ledger Nano',
      kind: 'hardware-wallet',
      blurb: 'A small USB device that keeps your private keys off your phone and computer. You approve each transfer on the device itself.',
    },
    {
      asin: 'B07P3XZKWV',
      name: "D'CENT Biometric Wallet",
      kind: 'hardware-wallet',
      blurb: 'A hardware wallet with a fingerprint sensor and its own screen, so you check and approve each transfer on the device.',
    },
    {
      asin: 'B0CL9V9RR4',
      name: 'Tangem Wallet (3-card pack)',
      kind: 'hardware-wallet',
      blurb: 'Card-shaped wallets you tap against your phone. The pack has three cards, so you can keep the extras as backups.',
    },
  ],
  /** Shown under every hardware-wallet link. Source: Ledger Academy, "Buying a Ledger from a third party". */
  walletBuyingNote:
    "Before you buy, check that the “Sold by” line names the wallet's maker or an authorized reseller. Never use a device that arrives with a recovery phrase or PIN already set.",
};

export const defaultAuthor = 'Satsplain Research Desk';

export const companyLine = `${site.name}, a ${site.company} company`;
export const publisherLine = `${site.name} is published by ${site.company}`;
export const cardStatementNote = `Charges appear as ${site.cardStatement} (${site.name} is a ${site.company} company).`;

/**
 * Amazon product URL for the Safety Kit.
 * Leave this empty until the listing exists. An https URL sets status to
 * "amazon" and wins over the pre-order link.
 */
const safetyKitAmazonUrl: string = '';

/** Stripe Payment Link for Safety Kit pre-orders. An https Amazon URL wins over this. */
const safetyKitPreorderUrl = 'https://buy.stripe.com/4gM3cvdAT5wheRIa589R600';

const safetyKitPrice = 39.99;

function safetyKitStatus(amazonUrl: string, preorderUrl: string): 'amazon' | 'preorder' | 'waitlist' {
  if (amazonUrl.startsWith('https://')) return 'amazon';
  if (preorderUrl.startsWith('https://')) return 'preorder';
  return 'waitlist';
}

export const safetyKit: {
  amazonUrl: string;
  preorderUrl: string;
  price: number;
  currency: 'USD';
  status: 'amazon' | 'preorder' | 'waitlist';
} = {
  amazonUrl: safetyKitAmazonUrl,
  preorderUrl: safetyKitPreorderUrl,
  price: safetyKitPrice,
  currency: 'USD',
  status: safetyKitStatus(safetyKitAmazonUrl, safetyKitPreorderUrl),
};

export const safetyKitDisclosure =
  'Satsplain makes and will sell this kit, so we have a financial interest. Our articles stay educational and never require buying anything. A paper backup is fine.';

function httpsUrl(value: string | undefined) {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:') return '';
    return trimmed;
  } catch {
    return '';
  }
}

export const waitlist = {
  formAction: httpsUrl(import.meta.env.PUBLIC_WAITLIST_FORM_ACTION),
  emailField: 'email',
  honeypotField: 'leave_blank',
};
