#pragma once
#include <stdbool.h>

typedef struct LXSession LXSession;

// All calls use one owner on the main actor. The engine copies the request.
LXSession * _Nullable lx_start(const char * _Nonnull json);
char * _Nullable lx_poll(LXSession * _Nonnull session);
void lx_free_string(char * _Nonnull json);
void lx_answer(LXSession * _Nonnull session, bool accept);
void lx_cancel(LXSession * _Nonnull session);
void lx_destroy(LXSession * _Nonnull session);
