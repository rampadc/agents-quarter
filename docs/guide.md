# Your companion and local models

Your companion answers three questions from the records Agents Quarter already keeps. This page is about the optional fourth: asking a model.

With no `guide.json`, there is no model and no network traffic. Only addresses on this computer are accepted, and proxy settings are ignored.

## Set up a model

You need a service on your computer with a chat completions address, such as Ollama, LM Studio or llama.cpp. It has not been tested with those products yet, only with a stand-in that follows the same format.

Create `guide.json` in the private data directory, `~/.agent-quarter` unless you changed it, then restart Agents Quarter:

```json
{
  "version": 1,
  "url": "http://127.0.0.1:11434/v1/chat/completions",
  "models": [
    { "id": "your-small-model", "contextTokens": 8192 },
    { "id": "your-large-model", "contextTokens": 32768, "efforts": ["low", "medium", "high"] }
  ],
  "presets": {
    "quick": { "model": "your-small-model" },
    "standard": { "model": "your-small-model" },
    "deep": { "model": "your-large-model", "effort": "high" }
  },
  "dailyOutputTokens": 20000,
  "timeoutSeconds": 60
}
```

List only the effort levels a model accepts. If your service needs a key, set `AGENT_QUARTER_GUIDE_KEY` when you start Agents Quarter. The key stays in the service and is never sent to the page.

Some local services can pass requests on to a cloud model. Agents Quarter cannot see that. Check the model you name.

## Presets

| Preset | Longest answer | Used by default for |
|---|---|---|
| Quick | 256 tokens | The lobby |
| Standard | 768 tokens | Engineering and Verification floors |
| Deep | 1536 tokens | Incident review and Architecture floors |

Every floor starts as Engineering. You choose what a floor does, or one preset for everywhere, in your companion's settings.

If a preset asks for an effort its model does not support, your companion names the model that would be used instead. If none fits, nothing is sent.

## What is sent, and when

Nothing is sent until you allow a floor and press **Ask**. Walking, changing floor and opening your companion send nothing. **See what is sent with it** lists the records first. If they change while the list is open, nothing is sent until you have seen the new list.

- **On a floor:** its workers, their current state and up to 60 recent events. If a worker is selected, only theirs.
- **With Deep:** also who exchanged work with whom.
- **In the lobby:** the name of each floor and its totals.

Records are cleaned of likely credentials again before they are sent. The model has no tools and cannot change anything.

Your companion cancels the question if you close the panel, leave the floor, turn on privacy mode, withdraw permission, or if a worker in the records is hidden. A late answer is thrown away. Questions and answers are not saved.

## Limits

The daily limit counts the longest possible answer first, then corrects it to the length the service reports. A failed or cancelled question keeps the full charge, because the model may have done the work. Nothing is retried.

To turn this off, delete `guide.json` and restart.
