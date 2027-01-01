# Tag reviews

The home Mac checks the production search index every two minutes while
logged in. Launchd runs one copy at a time. It compares published source
paths with a local record, so edits, approvals and renumbered note URLs
do not requeue old posts. A rename counts as a new post. Drafts, standalone
pages and photos with no text receive no suggestions.

Qwen3-Embedding-0.6B runs locally. The worker compares the post with the
site's tags and can also propose a word used in at least three posts.
A weak existing match appears as a possible match. Suggestions need a
decision in the notes bot's private chat. Each Yes updates just that tag
in the latest Markdown on GitHub. No only updates the review. The bot
stores reviews in Netlify Blobs and accepts button presses only from its
owner on the original message. Keep Telegram webhook delivery serial
(`max_connections=1`) with `message` and `callback_query` enabled.

## Home Mac

Use Node 24. Copy the two modules and install-agent.sh into
`~/.local/share/tanvi-tags` (mode 700). In that directory, run
`npm install node-llama-cpp@latest` and place the
[Q8_0 model](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF)
in `qwen.gguf`. Store the random production Netlify `TAG_REVIEW_KEY` in
`review.key` (mode 600). GitHub and Telegram credentials stay on Netlify.

1. Check the live endpoint with `node worker.mjs check`.
2. Run `node worker.mjs seed` once to skip the archive. Keep `state.json`
   when upgrading. Clear `vectors.json` when changing models.
3. Run `sh install-agent.sh`. Rerun it after moving the Node executable.
4. Inspect `watch.log` and `watch-error.log`. Failures before a post gets
   recorded leave it pending for the next run. Stop with
   `launchctl bootout "gui/$(id -u)/in.tanvibhakta.tag-review"`.

For a local trial, download the production search index as `search.json`
and run `node worker.mjs trial search.json posts/blog/example.md` with
real source paths. This updates the vector cache without contacting
Telegram or changing the queue.

## Beeper

Reply to the bot's review with `+1 -2` to accept the first tag and skip
the second. Use `+all` or `-all` for all pending choices on that message.
An explicit number overrides the group choice. Numbers stay fixed when a
choice disappears from the keyboard. Replies to a review never publish a
note. Detached votes need a new reply to the original review.

The bot still accepts Telegram buttons. Both paths use the same decisions.
Trial messages are marked and cannot write to GitHub.
