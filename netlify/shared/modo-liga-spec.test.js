const test = require("node:test");
const assert = require("node:assert/strict");
const FIRST_SPEC_CODE = 902000034;
const {
  getAvailableModoLigaSpecOptions,
  getAvailableModoLigaSpecLetters,
  normalizeSpecAvatar,
  normalizeSpecHour,
  normalizeSpecLetter,
  normalizeSpecSelection,
  specPathForSelection,
} = require("./modo-liga-spec");

test("normalizes Modo Liga hours and maps letter codes to the SPEC storage path", () => {
  assert.equal(normalizeSpecHour("Quarta - 00h"), "00");
  assert.equal(normalizeSpecHour("01h"), "01");
  assert.equal(normalizeSpecHour("02H"), "02");
  assert.equal(normalizeSpecHour("20h"), "20");
  assert.equal(normalizeSpecHour("14h"), "");
  assert.equal(normalizeSpecLetter(" e "), "E");
  assert.equal(normalizeSpecLetter("AA"), "");
  assert.equal(specPathForSelection("21h", "A"), "teams/modo-liga/logos/spec/21H/902000034.png");
  assert.equal(specPathForSelection("01h", "A"), "teams/modo-liga/logos/spec/01H/902000034.png");
  assert.equal(specPathForSelection("02H", "A"), "teams/modo-liga/logos/spec/02H/902000034.png");
  assert.equal(specPathForSelection("21h", "Z"), `teams/modo-liga/logos/spec/21H/${FIRST_SPEC_CODE + 25}.png`);
  assert.equal(normalizeSpecAvatar("avatar:kelly"), "avatar:kelly");
  assert.equal(normalizeSpecAvatar("avatar:unknown"), "");
  assert.equal(normalizeSpecSelection("avatar:maxim"), "avatar:maxim");
  assert.equal(specPathForSelection("21h", "avatar:kelly"), "teams/modo-liga/logos/spec/21H/902000007.png");
});

test("returns only letters free at every selected hour, including active checkout holds", async () => {
  const hours = ["20", "21", "22", "23"];
  const blocked = new Map(hours.map(hour => [hour, new Set()]));
  for (const hour of hours) {
    for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
      if (letter !== "A" && letter !== "E") blocked.get(hour).add(letter);
    }
  }
  const bucket = {
    getFiles: async ({ prefix }) => {
      const hour = prefix.match(/\/(\d{2})H\//)[1];
      return [[...blocked.get(hour)].map(letter => ({
        name: `${prefix}${FIRST_SPEC_CODE + letter.charCodeAt(0) - 65}.png`,
      }))];
    },
  };
  let lockDocuments = [];
  const lock = { id: "21_E", data: () => ({
    hour: "21", letter: "E", status: "pending", expiresAt: new Date(Date.now() + 60_000),
  }) };
  const db = {
    collection: name => {
      assert.equal(name, "modo_liga_spec_letter_locks");
      return {
        where: (field, operator, value) => {
          assert.equal(field, "hour");
          assert.equal(operator, "in");
          assert.deepEqual(value, hours);
          return { get: async () => ({ docs: lockDocuments }) };
        },
      };
    },
  };
  assert.deepEqual(await getAvailableModoLigaSpecLetters({ db, bucket, hours }), ["A", "E"]);
  lockDocuments = [lock];
  assert.deepEqual(await getAvailableModoLigaSpecLetters({ db, bucket, hours }), ["A"]);
  lockDocuments = [{
    data: () => ({
      hour: "21", letter: "E", status: "pending", expiresAt: new Date(Date.now() - 1),
    }),
  }];
  assert.deepEqual(await getAvailableModoLigaSpecLetters({ db, bucket, hours }), ["A", "E"]);
});

test("returns avatar codes that are free across every selected hour", async () => {
  const hours = ["20", "21"];
  const occupiedByHour = new Map(hours.map(hour => [hour, new Set()]));
  const bucket = {
    getFiles: async ({ prefix }) => {
      const hour = prefix.match(/\/(\d{2})H\//)[1];
      return [[...occupiedByHour.get(hour)].map(code => ({ name: `${prefix}${code}.png` }))];
    },
  };
  let lockDocuments = [];
  const db = {
    collection: name => {
      assert.equal(name, "modo_liga_spec_letter_locks");
      return {
        where: (field, operator, value) => {
          assert.equal(field, "hour");
          assert.equal(operator, "in");
          assert.deepEqual(value, hours);
          return { get: async () => ({ docs: lockDocuments }) };
        },
      };
    },
  };

  lockDocuments = [{
    data: () => ({
      hour: "21",
      selection: "avatar:kelly",
      status: "paid",
      expiresAt: null,
    }),
  }];
  const options = await getAvailableModoLigaSpecOptions({ db, bucket, hours });
  assert.deepEqual(options.availableAvatars.map(avatar => avatar.selection), [
    "avatar:maxim",
    "avatar:andrew",
  ]);

  occupiedByHour.get("20").add("902000030");
  const afterUpload = await getAvailableModoLigaSpecOptions({ db, bucket, hours });
  assert.deepEqual(afterUpload.availableAvatars.map(avatar => avatar.selection), [
    "avatar:andrew",
  ]);

  lockDocuments = [{
    data: () => ({
      hour: "21",
      selection: "avatar:kelly",
      status: "pending",
      expiresAt: new Date(Date.now() - 1),
    }),
  }];
  const afterExpiry = await getAvailableModoLigaSpecOptions({ db, bucket, hours });
  assert.deepEqual(afterExpiry.availableAvatars.map(avatar => avatar.selection), [
    "avatar:kelly",
    "avatar:andrew",
  ]);
});

test("releases old paid SPEC locks on another date but keeps current and live holds", async () => {
  const date = "2026-11-29";
  const hours = ["20"];
  const lockDocuments = [
    { data: () => ({ hour: "20", letter: "A", status: "paid", expiresAt: null }) },
    { data: () => ({ date: "2026-11-26", hour: "20", letter: "B", status: "paid", expiresAt: null }) },
    { data: () => ({
      date: "2026-11-26", hour: "20", letter: "C", status: "pending",
      expiresAt: new Date(Date.now() + 60_000),
    }) },
    { data: () => ({
      date, hour: "20", letter: "D", status: "pending",
      expiresAt: new Date(Date.now() + 60_000),
    }) },
    { data: () => ({ date, hour: "20", letter: "G", status: "paid", expiresAt: null }) },
    { data: () => ({
      hour: "20", letter: "E", status: "pending",
      expiresAt: new Date(Date.now() + 60_000),
    }) },
    { data: () => ({
      date, hour: "20", letter: "F", status: "pending",
      expiresAt: new Date(Date.now() - 1),
    }) },
  ];
  const db = {
    collection: name => ({
      where: (field, operator, value) => ({
        get: async () => {
          if (name === "registrations") {
            assert.equal(field, "date");
            assert.equal(operator, "==");
            assert.equal(value, date);
            return { docs: [] };
          }
          assert.equal(name, "modo_liga_spec_letter_locks");
          assert.equal(field, "hour");
          assert.equal(operator, "in");
          assert.deepEqual(value, hours);
          return { docs: lockDocuments };
        },
      }),
    }),
  };
  const bucket = { getFiles: async () => [[]] };

  const options = await getAvailableModoLigaSpecOptions({ db, bucket, hours, date });
  assert.deepEqual(options.availableLetters, "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    .split("")
    .filter(letter => !["D", "E", "G"].includes(letter)));
});

test("blocks SPEC selections already assigned to Modo Liga registrations for the selected date and hour", async () => {
  const date = "2026-11-26";
  const hours = ["00"];
  const registrations = [
    {
      date,
      eventType: "modo-liga",
      schedule: "Quinta - 00h",
      status: "paid",
      modoLigaSpecLetter: "C",
    },
    {
      date,
      eventType: "TREINO MODO LIGA",
      schedule: "00h",
      status: "confirmed",
      modoLigaSpecLetter: "Z",
    },
    {
      date: "2026-11-27",
      eventType: "modo-liga",
      schedule: "00h",
      status: "confirmed",
      modoLigaSpecLetter: "A",
    },
    {
      date,
      eventType: "modo-liga",
      schedule: "00h",
      status: "pending",
      modoLigaSpecLetter: "B",
    },
    {
      date,
      eventType: "modo-liga",
      schedule: "00h",
      status: "confirmed",
      modoLigaSpecAvatar: "avatar:maxim",
    },
  ];
  const db = {
    collection: name => ({
      where: (field, operator, value) => ({
        get: async () => {
          if (name === "registrations") {
            assert.equal(field, "date");
            assert.equal(operator, "==");
            assert.equal(value, date);
            return { docs: registrations.map(data => ({ data: () => data })) };
          }
          assert.equal(name, "modo_liga_spec_letter_locks");
          assert.equal(field, "hour");
          assert.equal(operator, "in");
          assert.deepEqual(value, hours);
          return { docs: [] };
        },
      }),
    }),
  };
  const bucket = {
    getFiles: async () => [[]],
  };

  const options = await getAvailableModoLigaSpecOptions({ db, bucket, hours, date });
  assert.equal(options.availableLetters.includes("C"), false);
  assert.equal(options.availableLetters.includes("Z"), false);
  assert.equal(options.availableLetters.includes("A"), true);
  assert.equal(options.availableLetters.includes("B"), true);
  assert.equal(options.availableLetters.length, 24);
  assert.equal(options.availableAvatars.some(avatar => avatar.selection === "avatar:maxim"), false);
});
test("keeps an avatar available at other hours when it is used at one hour", async () => {
  const date = "2026-11-27";
  const registration = {
    date,
    eventType: "modo-liga",
    schedule: "19h",
    status: "confirmed",
    modoLigaSpecAvatar: "avatar:kelly",
  };
  const db = {
    collection: name => ({
      where: (field, operator, value) => ({
        get: async () => {
          if (name === "registrations") {
            assert.equal(field, "date");
            assert.equal(operator, "==");
            assert.equal(value, date);
            return { docs: [{ data: () => registration }] };
          }
          assert.equal(name, "modo_liga_spec_letter_locks");
          assert.equal(field, "hour");
          assert.equal(operator, "in");
          return { docs: [] };
        },
      }),
    }),
  };
  const bucket = {
    getFiles: async ({ prefix }) => [[
      ...(prefix.endsWith("/19H/")
        ? [{ name: `${prefix}902000007.png` }]
        : []),
    ]],
  };

  const at19 = await getAvailableModoLigaSpecOptions({ db, bucket, hours: ["19"], date });
  const at23 = await getAvailableModoLigaSpecOptions({ db, bucket, hours: ["23"], date });

  assert.equal(at19.availableAvatars.some(avatar => avatar.selection === "avatar:kelly"), false);
  assert.deepEqual(
    at23.availableAvatars.map(avatar => avatar.selection),
    ["avatar:kelly", "avatar:maxim", "avatar:andrew"],
  );
});
