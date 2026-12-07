/**
 * Project templates. Each template builds a board (see ChalkBoard.serialize() for the shape).
 * `example: true` templates are also listed under "Examples" so they can be opened for reference.
 */
const Templates = {
  list: [
    {
      id: 'blank',
      name: 'Blank',
      description: 'An empty chalkboard. Meeting panels off.',
      color: '#86efac',
      build: () => ChalkBoard.empty()
    }
  ],

  get(id) {
    return this.list.find(t => t.id === id) || this.list[0];
  },

  examples() {
    return this.list.filter(t => t.example);
  }
};
window.Templates = Templates;
