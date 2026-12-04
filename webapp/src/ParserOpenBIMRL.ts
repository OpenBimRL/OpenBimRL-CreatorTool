import { Edge, isEdge, isNode, Position } from '@vue-flow/core';
import dagre, { graphlib } from 'dagre';
import { v4 as uuidv4 } from 'uuid';
import type {
    CustomNode,
    GraphJSON,
    ParseOptions,
    ResultSets,
    Rule,
    RuleSet,
    RulesOrRuleSets,
    SubChecks,
} from './components/graph/Types';

type Elements = Array<CustomNode | Edge>;

/** Schema version written by the creator. Matches current creator exports such as Expositionsklassen. */
export const CURRENT_SCHEMA_VERSION = '2026.3.1';

export interface BuildOptions {
    uuid?: string;
    description?: string;
    version?: string;
}

function escapeAttr(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function asArray<T>(value: T | T[] | undefined | null): T[] {
    if (value == null) return [];
    return Array.isArray(value) ? value : [value];
}

function collectClusterContents(container: any, nodes: any[], edges: any[]) {
    for (const cluster of asArray(container?.Cluster)) {
        const sub = cluster?.SubGraph;
        if (!sub) continue;
        nodes.push(...asArray(sub.Node));
        edges.push(...asArray(sub.Edge));
        collectClusterContents(sub, nodes, edges);
    }
}

/**
 * @author Marcel Stepien
 * @modifiedBy Florian Mirko Becker
 * @version 2023.05.11 (ISO 8601)
 */
export default class Parser {
    constructor() {}

    /**
     * Creates an XML document, providing the elements of the scene graph.
     *
     * @param elements
     */
    build(
        elements: Elements,
        subChecks: SubChecks,
        resultSets: ResultSets,
        name: string,
        options: BuildOptions = {},
    ): string {
        const version = options.version || CURRENT_SCHEMA_VERSION;
        let rootString =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<openBIMRLType version="' +
            escapeAttr(version) +
            '" xmlns="http://inf.bi.rub.de/OpenBimRL">' +
            '<BIMRule name="' +
            escapeAttr(name) +
            '"' +
            (options.description ? ' description="' + escapeAttr(options.description) + '"' : '') +
            '></BIMRule></openBIMRLType>';

        let parser = new DOMParser();
        let xmlDoc = parser.parseFromString(rootString, 'text/xml');

        let root = xmlDoc.getElementsByTagName('BIMRule');
        let nodePrecalculations = xmlDoc.createElementNS(
            'http://inf.bi.rub.de/OpenBimRL',
            'Precalculations',
        );

        let nodeModelCheck = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'ModelCheck');
        nodeModelCheck.setAttribute('name', name);

        root[0].appendChild(nodePrecalculations);
        root[0].appendChild(nodeModelCheck);

        let nodeRuleIdentifiers = xmlDoc.createElementNS(
            'http://inf.bi.rub.de/OpenBimRL',
            'RuleIdentifiers',
        );
        nodeModelCheck.appendChild(nodeRuleIdentifiers);

        let ruleIdentifierIds: { [key: string]: Element } = {};

        let filteredNodes = elements.filter(element => isNode(element));

        //Process and parse nodes
        for (let index in filteredNodes) {
            let el = filteredNodes[index];

            if (el.type === 'ruleIdentifier') {
                let n = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'RuleIdentifier');
                n.setAttribute('label', el.data.label);
                if (el.position) {
                    n.setAttribute('xPos', String(Math.round(el.position.x || 0)));
                    n.setAttribute('yPos', String(Math.round(el.position.y || 0)));
                }
                if (typeof el.data?.hidden === 'boolean') {
                    n.setAttribute('hidden', String(el.data.hidden));
                }

                //memorize id for filtering
                ruleIdentifierIds[el.id] = n;

                nodeRuleIdentifiers.appendChild(n);
            } else {
                let n = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'Node');
                n.setAttribute('id', el.id);
                if (el.position) {
                    n.setAttribute('xPos', String(Math.round(el.position.x || 0)));
                    n.setAttribute('yPos', String(Math.round(el.position.y || 0)));
                }
                if (typeof el.data?.debug === 'boolean') {
                    n.setAttribute('debug', String(el.data.debug));
                }

                if (el.data) {
                    n.setAttribute('function', el.data.name);

                    if (el.type !== 'inputType') {
                        //set label as alias, if it is not an input node
                        n.setAttribute('alias', el.data.label);
                    }
                }

                if (el.data.inputs) {
                    let inputs = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'Inputs');
                    for (let inputIndex in el.data.inputs) {
                        let inputObj = el.data.inputs[inputIndex];
                        let input = xmlDoc.createElementNS(
                            'http://inf.bi.rub.de/OpenBimRL',
                            'Input',
                        );
                        input.setAttribute('name', inputObj.name);

                        if (inputObj.value) {
                            //set value instead, if it exists
                            input.setAttribute('value', inputObj.value);
                        }
                        if (inputObj.typeHint) {
                            input.setAttribute('typeHint', inputObj.typeHint);
                        }
                        if (inputObj.collectionType) {
                            input.setAttribute('collectionType', inputObj.collectionType);
                        }

                        inputs.appendChild(input);
                    }

                    if (el.data.inputs.length !== 0) {
                        n.appendChild(inputs);
                    }
                }

                if (el.data.outputs) {
                    let outputs = xmlDoc.createElementNS(
                        'http://inf.bi.rub.de/OpenBimRL',
                        'Outputs',
                    );
                    for (let outputIndex in el.data.outputs) {
                        let outputObj = el.data.outputs[outputIndex];

                        let output = xmlDoc.createElementNS(
                            'http://inf.bi.rub.de/OpenBimRL',
                            'Output',
                        );
                        output.setAttribute('name', outputObj.name);

                        if (outputObj.value) {
                            output.setAttribute('value', outputObj.value);
                        }
                        if (outputObj.typeHint) {
                            output.setAttribute('typeHint', outputObj.typeHint);
                        }
                        if (outputObj.collectionType) {
                            output.setAttribute('collectionType', outputObj.collectionType);
                        }

                        if (el.type === 'inputType') {
                            //set label instead, if it is an inputType
                            output.setAttribute('value', el.data.label);
                        }

                        outputs.appendChild(output);
                    }

                    if (el.data.outputs.length !== 0) {
                        n.appendChild(outputs);
                    }
                }

                if (el.type === 'codeType' && el.data.scriptSource) {
                    const script = xmlDoc.createElementNS(
                        'http://inf.bi.rub.de/OpenBimRL',
                        'Script',
                    );
                    script.setAttribute('language', el.data.scriptLanguage || 'kotlin');
                    script.appendChild(xmlDoc.createCDATASection(el.data.scriptSource));
                    // Insert Script before Inputs/Outputs if present
                    const firstChild = n.firstChild;
                    if (firstChild) {
                        n.insertBefore(script, firstChild);
                    } else {
                        n.appendChild(script);
                    }
                }

                nodePrecalculations.appendChild(n);
            }
        }

        let filteredEdges = elements.filter(element => isEdge(element)) as Array<Edge>;

        //Process and parse edges
        for (let index in filteredEdges) {
            let el = filteredEdges[index];

            //Skip, if its an edge to an identifier
            if (ruleIdentifierIds[el.target]) {
                ruleIdentifierIds[el.target].setAttribute('source', el.source);

                if (el.sourceHandle) {
                    ruleIdentifierIds[el.target].setAttribute('sourceHandle', el.sourceHandle);
                } else {
                    //create a default sourceHandle, if no specific is set
                    ruleIdentifierIds[el.target].setAttribute('sourceHandle', '0');
                }
            } else {
                let e = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'Edge');
                e.setAttribute('id', el.id);

                e.setAttribute('source', el.source);
                if (el.sourceHandle) {
                    e.setAttribute('sourceHandle', el.sourceHandle);
                }

                e.setAttribute('target', el.target);
                if (el.targetHandle) {
                    e.setAttribute('targetHandle', el.targetHandle);
                }

                nodePrecalculations.appendChild(e);
            }
        }

        // Drop RuleIdentifiers that were never wired to a precalculation output.
        // Emitting them without source/sourceHandle makes the engine NPE on check.
        for (const id of Object.keys(ruleIdentifierIds)) {
            const n = ruleIdentifierIds[id];
            if (!n.getAttribute('source')) {
                nodeRuleIdentifiers.removeChild(n);
                delete ruleIdentifierIds[id];
            }
        }

        let nodeModelSubChecks = xmlDoc.createElementNS(
            'http://inf.bi.rub.de/OpenBimRL',
            'ModelSubChecks',
        );
        nodeModelCheck.appendChild(nodeModelSubChecks);

        for (const index in subChecks) {
            const subCheck = subChecks[index];
            const nodeModelSubCheck = xmlDoc.createElementNS(
                'http://inf.bi.rub.de/OpenBimRL',
                'ModelSubCheck',
            );
            nodeModelSubCheck.setAttribute('name', subCheck.name);
            if (subCheck.description) {
                nodeModelSubCheck.setAttribute('description', String(subCheck.description));
            }
            nodeModelSubChecks.appendChild(nodeModelSubCheck);

            if (typeof subCheck.applicability !== 'undefined') {
                if (subCheck.applicability.length > 0) {
                    const nodeApplicability = xmlDoc.createElementNS(
                        'http://inf.bi.rub.de/OpenBimRL',
                        'Applicability',
                    );
                    nodeModelSubCheck.appendChild(nodeApplicability);

                    this.handleRulesOrRuleSets(xmlDoc, nodeApplicability, subCheck.applicability);
                }
            }

            if (typeof subCheck.rulesOrRuleSets !== 'undefined') {
                if (subCheck.rulesOrRuleSets.length > 0) {
                    this.handleRulesOrRuleSets(xmlDoc, nodeModelSubCheck, subCheck.rulesOrRuleSets);
                }
            }
        }

        const nodeResultSets = xmlDoc.createElementNS(
            'http://inf.bi.rub.de/OpenBimRL',
            'ResultSets',
        );
        nodeModelCheck.appendChild(nodeResultSets);
        for (const index in resultSets) {
            const resultSet = resultSets[index];
            const nodeResultSet = xmlDoc.createElementNS(
                'http://inf.bi.rub.de/OpenBimRL',
                'ResultSet',
            );
            nodeResultSet.setAttribute('name', resultSet.name);
            nodeResultSet.setAttribute('elements', resultSet.elements);
            nodeResultSet.setAttribute('filter', resultSet.filter);
            nodeResultSets.appendChild(nodeResultSet);
        }

        const uuid = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'uuid');
        uuid.textContent = options.uuid || createUniqueID();
        root[0].appendChild(uuid);

        const serializer = new XMLSerializer();
        const xmlString = serializer.serializeToString(xmlDoc);

        return xmlString;
    }

    handleRulesOrRuleSets(xmlDoc: Document, parent: Element, rulesOrRuleSets: RulesOrRuleSets) {
        for (const index in rulesOrRuleSets) {
            const ruleOrRuleSet = rulesOrRuleSets[index];

            if (ruleOrRuleSet.type === 'rule') {
                const rule = ruleOrRuleSet as Rule;
                const nodeRule = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'Rule');

                if (typeof ruleOrRuleSet.label !== 'undefined') {
                    if (ruleOrRuleSet.label !== '') {
                        nodeRule.setAttribute('label', ruleOrRuleSet.label);
                    }
                }

                if (rule.quantifier) {
                    if (rule.quantifier !== new String() || rule.quantifier !== 'undefined') {
                        nodeRule.setAttribute('quantifier', rule.quantifier);
                    }
                }

                nodeRule.setAttribute('operator', rule.operator);
                nodeRule.setAttribute('operand1', rule.operand1);
                nodeRule.setAttribute('operand2', rule.operand2);
                parent.appendChild(nodeRule);
            }

            if (ruleOrRuleSet.type !== 'ruleSet') continue;

            const ruleSet = ruleOrRuleSet as RuleSet;
            const nodeRules = xmlDoc.createElementNS('http://inf.bi.rub.de/OpenBimRL', 'Rules');

            if (typeof ruleSet.label !== 'undefined' && ruleSet.label !== '') {
                nodeRules.setAttribute('label', ruleSet.label);
            }

            nodeRules.setAttribute('operator', ruleSet.operator);
            parent.appendChild(nodeRules);
            this.handleRulesOrRuleSets(xmlDoc, nodeRules, ruleSet.rulesOrRuleSets);
        }
    }

    /**
     * Parses JSON data that has been converted from an XML document.
     *
     * @param data
     * @param opts
     * @returns
     */
    parse(data: any, opts: ParseOptions): GraphJSON {
        const wrapped = data['openBIMRLType'] || data['OpenBIMRL'];
        let bimRule = wrapped ? wrapped['BIMRule'] : data['BIMRule'];
        if (Array.isArray(bimRule)) {
            bimRule = bimRule[0];
        }
        if (!bimRule) {
            throw new Error(
                'Unrecognized OpenBimRL document. Expected BIMRule, OpenBIMRL, or openBIMRLType.',
            );
        }
        const ruleAttributes = bimRule._attributes || {};
        const ruleUuid =
            typeof bimRule.uuid === 'string'
                ? bimRule.uuid
                : typeof bimRule.uuid?._text === 'string'
                ? bimRule.uuid._text
                : undefined;
        let precalculations = bimRule['Precalculations'] || {};
        let ns = asArray(precalculations['Node']);
        let es = asArray(precalculations['Edge']);
        collectClusterContents(precalculations, ns, es);

        var graphElements: Elements = [];
        var nodeMap: { [key: string]: any } = {};

        //If Precalculations is checked in opts
        if (opts.enablePrecalculations) {
            //Parse Nodes
            for (let index in ns) {
                let n = ns[index];

                let inputHandles: Array<unknown> = [];
                if (typeof n['Inputs'] !== 'undefined') {
                    let ihs = n['Inputs']['Input'];

                    if (!Array.isArray(ihs)) {
                        ihs = [ihs];
                    }

                    for (let i in ihs) {
                        inputHandles.push({
                            index: i,
                            name: ihs[i]._attributes.name,
                            value: ihs[i]._attributes.value,
                            typeHint: ihs[i]._attributes.typeHint,
                            collectionType: ihs[i]._attributes.collectionType,
                        });
                    }
                }

                let outputHandles: Array<any> = [];
                if (typeof n['Outputs'] !== 'undefined') {
                    let ohs = n['Outputs']['Output'];

                    if (!Array.isArray(ohs)) {
                        ohs = [ohs];
                    }

                    for (let o in ohs) {
                        outputHandles.push({
                            index: o,
                            name: ohs[o]._attributes.name,
                            value: ohs[o]._attributes.value,
                            typeHint: ohs[o]._attributes.typeHint,
                            collectionType: ohs[o]._attributes.collectionType,
                        });
                    }
                }

                let nNameLbl = n._attributes.function;
                let nIcon = 'none'; //TODO - read custom icons
                let nDescription = 'none'; //TODO - read description

                let nT = 'functionType';
                let nCustomLbl = 'Node Label Here'; //Default Text if no Alias has been given
                let scriptSource: string | undefined;
                let scriptLanguage: string | undefined;

                if (nNameLbl.startsWith('visualize.')) {
                    nT = 'visualizeType';
                }

                if (nNameLbl === 'script.customScript' || nNameLbl?.startsWith('script.')) {
                    nT = 'codeType';
                }

                if (typeof n['Script'] !== 'undefined') {
                    nT = 'codeType';
                    const scriptNode = n['Script'];
                    scriptLanguage = scriptNode._attributes?.language || 'kotlin';
                    scriptSource =
                        typeof scriptNode._cdata !== 'undefined'
                            ? scriptNode._cdata
                            : typeof scriptNode._text !== 'undefined'
                            ? scriptNode._text
                            : typeof scriptNode === 'string'
                            ? scriptNode
                            : undefined;
                }

                const fileX = n._attributes.xPos;
                const fileY = n._attributes.yPos;
                const hasFilePosition = fileX !== undefined && fileY !== undefined;
                const debugAttr = n._attributes.debug;

                // input.* nodes stay input nodes even when they carry UI inputs (width, height, …).
                if (
                    nT !== 'codeType' &&
                    (nNameLbl === 'input.textInput' || nNameLbl?.startsWith('input.'))
                ) {
                    nT = 'inputType';
                    const outs = asArray(n['Outputs']?.['Output']);
                    nCustomLbl = outs[0]?._attributes?.value || n._attributes.alias || nCustomLbl;
                } else if (
                    nT !== 'codeType' &&
                    inputHandles.length == 0 &&
                    outputHandles.length == 1
                ) {
                    nT = 'inputType';
                    const outs = asArray(n['Outputs']?.['Output']);
                    nCustomLbl = outs[0]?._attributes?.value;
                } else if (n._attributes.alias) {
                    nCustomLbl = n._attributes.alias;
                }

                graphElements.push({
                    id: n._attributes.id,
                    type: nT, // Custom Node Type
                    data: {
                        name: nNameLbl,
                        icon: nIcon,
                        description: nDescription,
                        label: nCustomLbl,
                        inputs: inputHandles,
                        outputs: outputHandles,
                        selected: false,
                        hasFilePosition,
                        ...(debugAttr === 'true' || debugAttr === 'false'
                            ? { debug: debugAttr === 'true' }
                            : {}),
                        ...(scriptSource !== undefined
                            ? { scriptSource, scriptLanguage: scriptLanguage || 'kotlin' }
                            : {}),
                    },
                    position: hasFilePosition
                        ? { x: Number(fileX), y: Number(fileY) }
                        : { x: 0, y: 0 },
                });

                nodeMap[n._attributes.id] = n;
            }

            //Parse Edges
            for (let index in es) {
                let e = es[index];
                let eAttr = e._attributes;

                let sourceNode = nodeMap[eAttr.source];
                if (sourceNode === undefined) {
                    continue;
                }

                if (typeof sourceNode['Outputs'] !== 'undefined') {
                    let outputHandle = sourceNode['Outputs']['Output'];
                    if (!Array.isArray(outputHandle)) {
                        outputHandle = [outputHandle];
                    }

                    let handleIndex = eAttr.sourceHandle ? eAttr.sourceHandle : '0';

                    //Comment in to add Labels to the edge
                    //eAttr.label = outputHandle[handleIndex]._attributes["name"];
                }

                let targetNode = nodeMap[eAttr.target];
                if (targetNode === undefined) {
                    continue;
                }

                if (typeof targetNode['Inputs'] !== 'undefined') {
                    let inputHandle = targetNode['Inputs']['Input'];
                    if (!Array.isArray(inputHandle)) {
                        inputHandle = [inputHandle];
                    }

                    /*
                    if(typeof inputHandle[eAttr.targetHandle]._attributes["collectionType"] !== 'undefined'){
                        eAttr.animated = true;
                    }
                    */
                }

                eAttr.style = {
                    strokeWidth: 4,
                };

                graphElements.push(eAttr);
            }
        }

        let modelCheck = bimRule['ModelCheck'];
        let ruleIdentifiers = modelCheck['RuleIdentifiers'];
        if (opts.enableRuleIdentifier) {
            let rIArr = asArray(ruleIdentifiers['RuleIdentifier']);

            for (let index in rIArr) {
                let rI = rIArr[index];

                let nIcon = 'none'; //TODO - read custom icons
                let nDescription = 'none'; //TODO - read description

                let rIAttributes = rI._attributes ? rI._attributes : rI; //check if information are packaged as _attributes

                const riX = rIAttributes.xPos;
                const riY = rIAttributes.yPos;
                const riPlaced = riX !== undefined && riY !== undefined;
                let identifierNode = {
                    id: rIAttributes.label,
                    type: 'ruleIdentifier', // Custom Node Type
                    data: {
                        name: 'RuleIdentifier',
                        icon: nIcon,
                        description: nDescription,
                        label: rIAttributes.label,
                        hidden: rIAttributes.hidden === 'true',
                        hasFilePosition: riPlaced,
                        inputs: [
                            {
                                index: '0',
                                name: undefined,
                                value: undefined,
                            },
                        ],
                        outputs: [
                            {
                                index: '0',
                                name: undefined,
                                value: undefined,
                            },
                        ],
                        selected: false,
                    },
                    position: riPlaced ? { x: Number(riX), y: Number(riY) } : { x: 0, y: 0 },
                };

                graphElements.push(identifierNode);
                nodeMap[rIAttributes.label] = identifierNode;

                graphElements.push({
                    id: createUniqueID(),
                    source: rIAttributes.source,
                    sourceHandle: rIAttributes.sourceHandle,
                    target: rIAttributes.label,
                    targetHandle: '0',
                    style: {
                        strokeWidth: 4,
                    },
                });

                //Add a source if precalculations are not created
                if (typeof nodeMap[rIAttributes.source] === 'undefined') {
                    graphElements.push({
                        id: rIAttributes.source,
                        type: 'inputType', // Custom Node Type
                        data: {
                            name: 'InputNode',
                            icon: 'none',
                            description: 'none',
                            label: rIAttributes.source,
                            outputs: [{ index: '0', name: 'text' }],
                            selected: false,
                        },
                        position: { x: 0, y: 0 },
                    } as CustomNode);
                }
            }
        }

        let subChecks: Array<any> = [];
        let modelSubChecks = modelCheck['ModelSubChecks'];
        if (typeof modelSubChecks !== 'undefined') {
            let subChecksArr = modelSubChecks['ModelSubCheck'];
            if (typeof subChecksArr !== 'undefined') {
                if (!Array.isArray(subChecksArr)) {
                    subChecksArr = [subChecksArr];
                }

                for (let index in subChecksArr) {
                    let subCheck = subChecksArr[index];
                    let subCheckAttributes = subCheck._attributes ? subCheck._attributes : subCheck; //check if information are packaged as _attributes

                    let newApplicabilityList: Array<any> = [];
                    let newRulesOrRuleSetsList: Array<any> = [];
                    let newResultSetsList: Array<any> = [];

                    let subCheckItem = {
                        label: uuidv4(),
                        name: subCheckAttributes.name,
                        description: subCheckAttributes.description,
                        applicability: newApplicabilityList,
                        rulesOrRuleSets: newRulesOrRuleSetsList,
                        resultSets: newResultSetsList,
                    };

                    //Applicability
                    let applicability = subCheck['Applicability'];
                    if (applicability) {
                        subCheckItem.applicability = this.parseRulesAndRuleSets(applicability);
                    }

                    //RulesOrRuleSets — new documents may place a bare Rule directly under ModelSubCheck.
                    if (subCheck['Rules'] || subCheck['Rule']) {
                        subCheckItem.rulesOrRuleSets = this.parseRulesAndRuleSets(subCheck);
                    }

                    subChecks.push(subCheckItem);
                }
            }
        }

        //ResultSets
        let resultSetsArr: Array<any> = [];
        let resultSets = modelCheck['ResultSets'];
        if (resultSets) {
            let resultSetArr = resultSets['ResultSet'];
            if (resultSetArr) {
                if (!Array.isArray(resultSetArr)) {
                    resultSetArr = [resultSetArr];
                }

                for (let rsIndex in resultSetArr) {
                    let resultSet = resultSetArr[rsIndex];
                    let resultSetAttributes = resultSet._attributes
                        ? resultSet._attributes
                        : resultSet; //check if information are packaged as _attributes

                    resultSetsArr.push({
                        label: uuidv4(),
                        type: 'resultSet',
                        name: resultSetAttributes.name,
                        elements: resultSetAttributes.elements,
                        filter: resultSetAttributes.filter,
                    });
                }
            }
        }

        return {
            elements: this.getLayoutedElements(graphElements, 'LR')!,
            subChecks: subChecks,
            resultSets: resultSetsArr,
            ruleName: ruleAttributes.name,
            ruleDescription: ruleAttributes.description,
            ruleUuid: ruleUuid,
        }; //Apply layout and register elements

        /*
        if(this.enableRules){
            TODO
        }
        */
    }

    parseRulesAndRuleSets(element: any) {
        let rArS: Array<any> = [];

        let ruleSets = element['Rules'];
        if (ruleSets) {
            if (!Array.isArray(ruleSets)) {
                ruleSets = [ruleSets];
            }

            for (let rsIndex in ruleSets) {
                let ruleSet = ruleSets[rsIndex];

                let ruleSetAttributes = ruleSet._attributes ? ruleSet._attributes : ruleSet; //check if information are packaged as _attributes

                let newList: Array<any> = [];
                let ruleSetItem = {
                    label: ruleSetAttributes.label ? ruleSetAttributes.label : uuidv4(),
                    type: 'ruleSet',
                    operator: ruleSetAttributes.operator,
                    rulesOrRuleSets: newList,
                };

                ruleSetItem.rulesOrRuleSets = this.parseRulesAndRuleSets(ruleSet);
                rArS.push(ruleSetItem);

                //let temp_rArS = this.parseRulesAndRuleSets(ruleSet);
                //Array.prototype.push.apply(rArS, temp_rArS); //merging arrays recursivly
            }
        }

        let rules = element['Rule'];
        if (rules) {
            if (!Array.isArray(rules)) {
                rules = [rules];
            }

            for (let rIndex in rules) {
                let rule = rules[rIndex];
                let ruleAttributes = rule._attributes ? rule._attributes : rule; //check if information are packaged as _attributes

                let ruleItem = {
                    label: ruleAttributes.label ? ruleAttributes.label : uuidv4(),
                    type: 'rule',
                    quantifier: ruleAttributes.quantifier,
                    operator: ruleAttributes.operator,
                    operand1: ruleAttributes.operand1,
                    operand2: ruleAttributes.operand2,
                };

                rArS.push(ruleItem);
            }
        }

        return rArS;
    }

    getLayoutedElements(elements: Elements, direction = 'TB') {
        const nodeWidth = 450;
        const nodeHeight = 150;

        const placedNodes = elements.filter(element => isNode(element));
        const allPlaced =
            placedNodes.length > 0 && placedNodes.every(node => node.data?.hasFilePosition);
        if (allPlaced) {
            const isHorizontal = direction === 'LR';
            return elements.map(el => {
                if (isNode(el)) {
                    el.targetPosition = isHorizontal ? Position.Left : Position.Top;
                    el.sourcePosition = isHorizontal ? Position.Right : Position.Bottom;
                }
                return el;
            });
        }

        if (graphlib) {
            const dagreGraph = new graphlib.Graph();
            dagreGraph.setDefaultEdgeLabel(() => ({}));

            const isHorizontal = direction === 'LR';
            dagreGraph.setGraph({ rankdir: direction });

            elements.forEach(element => {
                if (isNode(element))
                    dagreGraph.setNode(element.id, { width: nodeWidth, height: nodeHeight });
                else dagreGraph.setEdge((element as Edge).source, (element as Edge).target);
            });

            dagre.layout(dagreGraph);

            return elements.map(el => {
                if (isNode(el)) {
                    const nodeWithPosition = dagreGraph.node(el.id);
                    el.targetPosition = isHorizontal ? Position.Left : Position.Top;
                    el.sourcePosition = isHorizontal ? Position.Right : Position.Bottom;

                    // unfortunately we need this little hack to pass a slightly different position
                    // to notify react flow about the change. Moreover we are shifting the dagre node position
                    // (anchor=center center) to the top left so it matches the react flow node anchor point (top left).
                    el.position = {
                        x: nodeWithPosition.x - nodeWidth / 2 + Math.random() / 1000,
                        y: nodeWithPosition.y - nodeHeight / 2,
                    };
                }
                return el;
            });
        }
    }
}

export function buildCurrentSchema(
    parser: Parser,
    graph: GraphJSON,
    fallbackName = 'graph.openbimrl',
): string {
    return parser.build(
        graph.elements,
        graph.subChecks,
        graph.resultSets,
        graph.ruleName || fallbackName,
        {
            uuid: graph.ruleUuid,
            description: graph.ruleDescription,
        },
    );
}

export function createUniqueID() {
    function chr4() {
        return Math.random().toString(16).slice(-4);
    }
    return (
        chr4() +
        chr4() +
        '-' +
        chr4() +
        '-' +
        chr4() +
        '-' +
        chr4() +
        '-' +
        chr4() +
        chr4() +
        chr4()
    );
}
