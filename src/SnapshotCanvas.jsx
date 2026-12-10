// Desenha UM snapshot (estruturas encadeadas com React Flow; vetores e hash com SVG).
// Usado pela tela principal e pelo modo Desafio.
import { useEffect, useMemo } from 'react';
import ReactFlow, { Background, Controls, ReactFlowProvider, useReactFlow } from 'reactflow';
import 'reactflow/dist/style.css';
import { nodeTypes } from './LinkedListNode';
import { ArrayCanvas } from './ArrayView';
import { snapshotToFlow } from './snapshotToFlow';

// Precisa estar dentro de <ReactFlowProvider> para usar fitView.
function Canvas({ snapshot }) {
  const { nodes, edges } = useMemo(() => snapshotToFlow(snapshot), [snapshot]);
  const { fitView } = useReactFlow();
  const nodeCount = nodes.length;

  // Reenquadra quando a quantidade de nós muda (inserção/remoção)
  useEffect(() => {
    const timer = setTimeout(() => fitView({ padding: 0.12, duration: 300, maxZoom: 1, minZoom: 0.2 }), 60);
    return () => clearTimeout(timer);
  }, [nodeCount, fitView]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding: 0.12, maxZoom: 1, minZoom: 0.2 }}
      minZoom={0.2}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
    >
      <Background />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

export function SnapshotCanvas({ snapshot }) {
  if (snapshot.view === 'array') return <ArrayCanvas snapshot={snapshot} />;
  return (
    <ReactFlowProvider>
      <Canvas snapshot={snapshot} />
    </ReactFlowProvider>
  );
}
