import type {
  ChatMessage,
  Entity,
  NPCActionResponse,
  NPCEntity,
  NPCRuntimeState,
  ObjectEntity,
  ObjectLocation,
  SceneDefinition,
  SceneRuntimeState,
  SessionEvent,
  Trigger,
} from "../types";

export const TILE_SIZE = 40;

export function npcs(scene: SceneDefinition): NPCEntity[] {
  return scene.entities.filter((e): e is NPCEntity => e.kind === "npc");
}

export function objects(scene: SceneDefinition): ObjectEntity[] {
  return scene.entities.filter(
    (e): e is ObjectEntity => e.kind === "object",
  );
}

export function entityById<T extends Entity = Entity>(
  scene: SceneDefinition,
  id: string,
): T | undefined {
  return scene.entities.find((e) => e.id === id) as T | undefined;
}

export function initialState(
  scene: SceneDefinition,
  playerName: string,
): SceneRuntimeState {
  const npcStates: Record<string, NPCRuntimeState> = {};
  const chats: Record<string, ChatMessage[]> = {};
  for (const npc of npcs(scene)) {
    npcStates[npc.id] = {
      trust: npc.initial_trust,
      mood: npc.initial_mood,
      recognized: [],
      revealed: [],
    };
    chats[npc.id] = [];
  }

  const object_locations: Record<string, ObjectLocation> = {};
  for (const obj of objects(scene)) {
    object_locations[obj.id] = obj.initial_location;
  }

  const startedAt = new Date().toISOString();
  const events: SessionEvent[] = [
    {
      turn: 0,
      at: startedAt,
      kind: "session_started",
      data: { sceneId: scene.id, playerName },
    },
  ];

  return {
    sceneId: scene.id,
    startedAt,
    player: {
      x: scene.spawn.x * TILE_SIZE + TILE_SIZE / 2,
      y: scene.spawn.y * TILE_SIZE + TILE_SIZE / 2,
    },
    facing: "down",
    player_name: playerName,
    player_inventory: [],
    object_locations,
    npcs: npcStates,
    chats,
    npcs_met: [],
    learned_concepts: [],
    fired_triggers: [],
    events,
    status: "playing",
    activeChat: null,
    // Mock mode is the default. The player must explicitly opt in to the LLM
    // (with a confirmation prompt) to make real API calls.
    used_mock_mode: true,
    mock_mode_active: true,
    turn: 0,
  };
}

// ---- Chat lifecycle ----

export function openChat(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  npcId: string,
): SceneRuntimeState {
  const justMet = !state.npcs_met.includes(npcId);
  const npc = entityById<NPCEntity>(scene, npcId);
  const chatIsEmpty = (state.chats[npcId]?.length ?? 0) === 0;
  const shouldFireOpener =
    chatIsEmpty && !!npc && typeof npc.opener_local === "string" && npc.opener_local.trim().length > 0;

  let next: SceneRuntimeState = {
    ...state,
    activeChat: npcId,
    npcs_met: justMet ? [...state.npcs_met, npcId] : state.npcs_met,
    events: justMet
      ? [
          ...state.events,
          {
            turn: state.turn,
            at: new Date().toISOString(),
            kind: "npc_met",
            data: { npc: npcId },
          },
        ]
      : state.events,
  };

  if (shouldFireOpener && npc) {
    const openerMood = npc.opener_mood ?? npc.initial_mood;
    const openerReveals = npc.opener_reveals ?? [];
    const npcState = next.npcs[npcId];
    const newRevealed = unique([...npcState.revealed, ...openerReveals]);
    const freshReveals = openerReveals.filter(
      (c) => !next.learned_concepts.includes(c),
    );
    const now = new Date().toISOString();

    const openerEvent: SessionEvent = {
      turn: next.turn,
      at: now,
      kind: "npc_reply",
      data: {
        from: npcId,
        reply_local: npc.opener_local,
        reply_en: npc.opener_en,
        mood: openerMood,
        trust_after: npcState.trust,
        recognized_concepts: [],
        revealed_concepts: openerReveals,
        mock: true,
        opener: true,
      },
    };

    const revealEvents: SessionEvent[] = freshReveals.map((concept) => ({
      turn: next.turn,
      at: now,
      kind: "concept_revealed",
      data: { from: npcId, concept },
    }));

    next = {
      ...next,
      npcs: {
        ...next.npcs,
        [npcId]: { ...npcState, mood: openerMood, revealed: newRevealed },
      },
      learned_concepts: unique([...next.learned_concepts, ...openerReveals]),
      chats: {
        ...next.chats,
        [npcId]: [
          ...next.chats[npcId],
          {
            role: "npc",
            text: npc.opener_local,
            translation: npc.opener_en,
            mood: openerMood,
            recognized_concepts: [],
            revealed_concepts: openerReveals,
            trust_after: npcState.trust,
          },
        ],
      },
      events: [...next.events, openerEvent, ...revealEvents],
    };

    for (const concept of openerReveals) {
      next = fireTriggersForRevealed(next, scene, npcId, concept);
    }
  }

  return next;
}

export function closeChat(state: SceneRuntimeState): SceneRuntimeState {
  return { ...state, activeChat: null };
}

export function appendPlayerMessage(
  state: SceneRuntimeState,
  npcId: string,
  text: string,
): SceneRuntimeState {
  const turn = state.turn + 1;
  return {
    ...state,
    turn,
    chats: {
      ...state.chats,
      [npcId]: [...state.chats[npcId], { role: "player", text }],
    },
    events: [
      ...state.events,
      {
        turn,
        at: new Date().toISOString(),
        kind: "player_message",
        data: { to: npcId, text_local: text },
      },
    ],
  };
}

export function applyNPCResponse(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  npcId: string,
  action: NPCActionResponse,
): SceneRuntimeState {
  const npcState = state.npcs[npcId];
  if (!npcState) return state;

  const newTrust = clamp(npcState.trust + action.trust_delta, 0, 5);
  const newRecognized = unique([...npcState.recognized, ...action.recognized_concepts]);
  const newRevealed = unique([...npcState.revealed, ...action.revealed_concepts]);

  const updatedNPC: NPCRuntimeState = {
    trust: newTrust,
    mood: action.mood,
    recognized: newRecognized,
    revealed: newRevealed,
  };

  const replyEvent: SessionEvent = {
    turn: state.turn,
    at: new Date().toISOString(),
    kind: "npc_reply",
    data: {
      from: npcId,
      reply_local: action.reply_local,
      reply_en: action.reply_en,
      mood: action.mood,
      trust_after: newTrust,
      recognized_concepts: action.recognized_concepts,
      revealed_concepts: action.revealed_concepts,
      mock: state.mock_mode_active,
    },
  };

  // New concepts the player has just learned (i.e., revealed by this NPC for
  // the first time in this session).
  const fresh = action.revealed_concepts.filter(
    (c) => !state.learned_concepts.includes(c),
  );

  const reveals: SessionEvent[] = fresh.map((concept) => ({
    turn: state.turn,
    at: new Date().toISOString(),
    kind: "concept_revealed",
    data: { from: npcId, concept },
  }));

  let next: SceneRuntimeState = {
    ...state,
    npcs: { ...state.npcs, [npcId]: updatedNPC },
    learned_concepts: unique([...state.learned_concepts, ...action.revealed_concepts]),
    chats: {
      ...state.chats,
      [npcId]: [
        ...state.chats[npcId],
        {
          role: "npc",
          text: action.reply_local,
          translation: action.reply_en,
          mood: action.mood,
          recognized_concepts: action.recognized_concepts,
          revealed_concepts: action.revealed_concepts,
          trust_after: newTrust,
        },
      ],
    },
    events: [...state.events, replyEvent, ...reveals],
  };

  // Fire triggers caused by recognized concepts (player → NPC).
  for (const concept of action.recognized_concepts) {
    next = fireTriggersForRecognized(next, scene, npcId, concept);
  }
  // Fire triggers caused by revealed concepts (NPC → player).
  for (const concept of action.revealed_concepts) {
    next = fireTriggersForRevealed(next, scene, npcId, concept);
  }

  return next;
}

// ---- Player actions ----

export function pickUpObject(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  objectId: string,
): SceneRuntimeState {
  if (state.player_inventory.includes(objectId)) return state;
  const turn = state.turn + 1;
  let next: SceneRuntimeState = {
    ...state,
    turn,
    player_inventory: [...state.player_inventory, objectId],
    object_locations: {
      ...state.object_locations,
      [objectId]: { kind: "held_by", entity_id: "player" },
    },
    events: [
      ...state.events,
      {
        turn,
        at: new Date().toISOString(),
        kind: "object_picked_up",
        data: { object: objectId },
      },
    ],
  };
  next = fireTriggers(next, scene, (t) =>
    t.condition.kind === "object_picked_up" && t.condition.object === objectId,
  );
  return next;
}

export function giveObject(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  objectId: string,
  toNpcId: string,
): SceneRuntimeState {
  if (!state.player_inventory.includes(objectId)) return state;
  const turn = state.turn + 1;
  let next: SceneRuntimeState = {
    ...state,
    turn,
    player_inventory: state.player_inventory.filter((id) => id !== objectId),
    object_locations: {
      ...state.object_locations,
      [objectId]: { kind: "held_by", entity_id: toNpcId },
    },
    events: [
      ...state.events,
      {
        turn,
        at: new Date().toISOString(),
        kind: "object_given",
        data: { object: objectId, to: toNpcId },
      },
    ],
  };
  next = fireTriggers(
    next,
    scene,
    (t) =>
      t.condition.kind === "object_given" &&
      t.condition.object === objectId &&
      t.condition.to_npc === toNpcId,
  );
  return next;
}

// ---- Mock mode ----

export function setMockMode(
  state: SceneRuntimeState,
  on: boolean,
): SceneRuntimeState {
  return {
    ...state,
    mock_mode_active: on,
    used_mock_mode: state.used_mock_mode || on,
  };
}

// ---- Session lifecycle ----

export function endSession(state: SceneRuntimeState): SceneRuntimeState {
  if (state.status === "ended") return state;
  return {
    ...state,
    status: "ended",
    events: [
      ...state.events,
      {
        turn: state.turn,
        at: new Date().toISOString(),
        kind: "session_ended",
        data: {},
      },
    ],
  };
}

// ---- Trigger machinery ----

function fireTriggersForRecognized(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  npcId: string,
  concept: string,
): SceneRuntimeState {
  return fireTriggers(
    state,
    scene,
    (t) =>
      t.condition.kind === "concept_recognized" &&
      t.condition.npc === npcId &&
      t.condition.concept === concept,
  );
}

function fireTriggersForRevealed(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  npcId: string,
  concept: string,
): SceneRuntimeState {
  return fireTriggers(
    state,
    scene,
    (t) =>
      t.condition.kind === "concept_revealed" &&
      t.condition.npc === npcId &&
      t.condition.concept === concept,
  );
}

function fireTriggers(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  match: (t: Trigger) => boolean,
): SceneRuntimeState {
  let next = state;
  for (const t of scene.triggers) {
    if (next.fired_triggers.includes(t.id)) continue;
    if (!match(t)) continue;
    next = {
      ...next,
      fired_triggers: [...next.fired_triggers, t.id],
      events: [
        ...next.events,
        {
          turn: next.turn,
          at: new Date().toISOString(),
          kind: "trigger_fired",
          data: { trigger_id: t.id, description: t.description },
        },
      ],
    };
    if (t.on_fire.includes("end_scene")) {
      next = endSession(next);
    }
  }
  return next;
}

// ---- Utilities ----

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function unique<T>(arr: T[]): T[] {
  return [...new Set(arr)];
}
