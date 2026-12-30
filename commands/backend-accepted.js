/*CMD
  command: /backend-accepted
  help: Internal backend acknowledgement
  need_reply: false
  auto_retry_time:
  answer:
  keyboard:
CMD*/

// The main link handler already tells the user that processing has started.
// Keep this callback silent to avoid duplicate messages.
