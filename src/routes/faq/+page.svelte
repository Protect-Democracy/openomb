<script lang="ts">
  /**
   * Inspiration from: https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/
   */
  import { page } from '$app/stores';
  import { slide } from 'svelte/transition';
  import { contactEmail } from '$config';
  import { faqs } from '$lib/content/faq';
  import ChevronDown from '$components/icons/ChevronDown.svelte';

  // State
  let expanded: { [key: string]: boolean } = {};

  // TODO: Setup hash handling when expanding.  Probably need
  // to use a store to handle the double "inputs" of the URL
  // and tapping/clicking.

  // Derived

  $: hash = $page.url.hash;
  $: faqHash = (hash || '').replace(/#faq-/, '');
  $: faqs.forEach((f) => {
    expanded[f.id] =
      typeof expanded[f.id] === 'boolean'
        ? expanded[f.id]
        : faqHash && f.id === faqHash
          ? true
          : false;
  });

  // Toggle
  const toggleExpanded = (id: string) => {
    expanded[id] = !expanded[id];
  };
</script>

<div class="page-container content-container">
  <h1>Frequently Asked Questions</h1>

  <p>
    If your question is not addressed here, please reach out to us at <a
      href="mailto:{contactEmail}">{contactEmail}</a
    >.
  </p>

  <div class="text-container">
    <iframe
      src="https://www.youtube.com/embed/videoseries?si=utGqWrbjq0c2E2FW&amp;list=PLZZGlWOJfMoLG7eyzlCkBP0IkuFG-5Y5P"
      title="YouTube video player"
      frameborder="0"
      allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      referrerpolicy="strict-origin-when-cross-origin"
    ></iframe>
  </div>

  <div class="text-container">
    <div class="has-js-only-block">
      <dl class="faqs">
        {#each faqs as faq (faq.id)}
          <dt id="faq-{faq.id}">
            <button
              type="button"
              class="like-text"
              aria-expanded={expanded[faq.id] ? 'true' : 'false'}
              aria-controls="faq-{faq.id}"
              on:click|preventDefault={() => toggleExpanded(faq.id)}
            >
              <!-- eslint-disable-next-line svelte/no-at-html-tags -->
              {@html faq.question}
              <span class="icon"><ChevronDown /></span></button
            >
          </dt>

          <dd id="faq-dd-{faq.id}">
            {#if expanded[faq.id]}
              <div transition:slide class="inner-dd">
                <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                {@html faq.answer}
              </div>
            {/if}
          </dd>
        {/each}
      </dl>
    </div>

    <noscript>
      <div class="no-js-only-block">
        <dl class="faqs">
          {#each faqs as faq, fi (fi)}
            <dt id="faq-{faq.id}">
              <!-- eslint-disable-next-line svelte/no-at-html-tags -->
              {@html faq.question}
            </dt>

            <dd id="faq-dd-{faq.id}">
              <!-- eslint-disable-next-line svelte/no-at-html-tags -->
              {@html faq.answer}
            </dd>
          {/each}
        </dl>
      </div>
    </noscript>
  </div>
</div>

<style>
  .faqs {
    padding-top: var(--spacing);

    dt {
      font-size: var(--font-size-large);
      margin-bottom: var(--spacing-half);

      button {
        display: block;
        width: 100%;

        display: flex;
        justify-content: space-between;
      }
    }

    dd {
      margin-left: 0;
      border-bottom: var(--border-weight) solid var(--color-text);
      margin-bottom: var(--spacing-double);
    }
  }

  /* NOTE: Cannot do global in nested selector
  /* https://github.com/sveltejs/svelte/issues/10540 */
  :global(iframe) {
    width: 100%;
    aspect-ratio: 16 / 9;
    margin-bottom: var(--spacing);
  }

  .icon {
    margin-left: var(--spacing);
    display: inline-block;
    min-width: 1em;
    width: 1em;
    height: 1em;
    margin-top: var(--spacing-small);
    transition: var(--transition);
  }

  [aria-expanded='true'] .icon {
    transform-origin: 50% 50%;
    transform: rotate(180deg);
  }
</style>
